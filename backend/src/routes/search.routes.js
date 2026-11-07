import express from "express";
import mongoose from "mongoose";
import { Track } from "../models/Track.js";

const SEARCH_INDEX = process.env.ATLAS_SEARCH_INDEX || "public-tracks-search";
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 20;
const SEARCHABLE_HIGHLIGHTS = new Set(["title", "description", "tags"]);

function readPaging(query) {
  const page = Number(query.page ?? 1);
  const limit = Number(query.limit ?? DEFAULT_LIMIT);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1) return null;
  return { page, limit: Math.min(limit, MAX_LIMIT) };
}

function readDate(value, endOfDay = false) {
  if (value === undefined || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return undefined;
  if (endOfDay) date.setUTCDate(date.getUTCDate() + 1);
  return date;
}

function readFilters(query) {
  const dateFrom = readDate(query.dateFrom);
  const dateToExclusive = readDate(query.dateTo, true);
  if (dateFrom === undefined || dateToExclusive === undefined) return null;
  if (dateFrom && dateToExclusive && dateFrom >= dateToExclusive) return null;
  return { dateFrom, dateToExclusive };
}

function normalizeSort(value) {
  return ["relevance", "date", "title"].includes(value) ? value : "relevance";
}

function envelope(items, page, limit, total, mode) {
  return { items, page, limit, total, pages: Math.max(1, Math.ceil(total / limit)), mode };
}

function publicTrack(track) {
  return {
    id: String(track._id),
    ownerId: String(track.ownerId),
    title: track.title,
    description: track.description ?? "",
    tags: track.tags ?? [],
    visibility: track.visibility ?? "private",
    duration: track.duration ?? null,
    hasCover: track.hasCover ?? false,
    originalName: track.originalName,
    mimeType: track.mimeType,
    size: track.size,
    createdAt: track.createdAt,
  };
}

function makeHighlights(track, query) {
  const terms = query.trim().split(/\s+/).filter(Boolean);
  const highlights = {};
  for (const field of SEARCHABLE_HIGHLIGHTS) {
    const value = Array.isArray(track[field]) ? track[field].join(" · ") : (track[field] ?? "");
    const matches = [...value.matchAll(new RegExp(terms.map(escapeRegex).join("|"), "giu"))];
    if (!matches.length) continue;
    const segments = [];
    let cursor = 0;
    for (const match of matches) {
      if (match.index < cursor) continue;
      if (match.index > cursor) segments.push({ value: value.slice(cursor, match.index), type: "text" });
      segments.push({ value: match[0], type: "hit" });
      cursor = match.index + match[0].length;
    }
    if (cursor < value.length) segments.push({ value: value.slice(cursor), type: "text" });
    highlights[field] = segments;
  }
  return highlights;
}

function atlasHighlights(value) {
  if (!Array.isArray(value)) return {};
  return Object.fromEntries(value
    .filter((item) => SEARCHABLE_HIGHLIGHTS.has(item.path))
    .map((item) => [item.path, item.texts ?? []]));
}

function isSearchIndexUnavailable(error) {
  const message = String(error?.message ?? "").toLowerCase();
  return /search index|mongot|index (?:is )?(?:not found|does not exist|not ready|building)|no such index/.test(message);
}

function rangeFilters(filters) {
  const range = {};
  if (filters.dateFrom) range.gte = filters.dateFrom;
  if (filters.dateToExclusive) range.lt = filters.dateToExclusive;
  return Object.keys(range).length ? [{ range: { path: "createdAt", ...range } }] : [];
}

function searchStage(query, filters) {
  return {
    $search: {
      index: SEARCH_INDEX,
      compound: {
        should: [
          { autocomplete: { query, path: "title", fuzzy: { maxEdits: 1 }, score: { boost: { value: 3 } } } },
          { autocomplete: { query, path: "tags", fuzzy: { maxEdits: 1 }, score: { boost: { value: 2 } } } },
          { autocomplete: { query, path: "description", fuzzy: { maxEdits: 1 } } },
          { autocomplete: { query, path: "searchAuthorName", fuzzy: { maxEdits: 1 } } },
          { text: { query, path: "title", fuzzy: { maxEdits: 1 }, score: { boost: { value: 3 } } } },
          { text: { query, path: "tags", fuzzy: { maxEdits: 1 }, score: { boost: { value: 2 } } } },
          { text: { query, path: "description", fuzzy: { maxEdits: 1 } } },
          { text: { query, path: "searchAuthorName", fuzzy: { maxEdits: 1 } } },
        ],
        minimumShouldMatch: 1,
        filter: [
          { equals: { path: "visibility", value: "public" } },
          ...rangeFilters(filters),
        ],
      },
      highlight: { path: ["title", "description", "tags"], maxNumPassages: 2 },
    },
  };
}

function sortFor(sort) {
  if (sort === "date") return { createdAt: -1, _id: -1 };
  if (sort === "title") return { title: 1, createdAt: -1, _id: -1 };
  return { score: -1, createdAt: -1, _id: -1 };
}

async function atlasSearch({ query, filters, page, limit, sort }) {
  const [result] = await Track.aggregate([
    searchStage(query, filters),
    // La vue publique restreint l'index ; ce filtre vérifie aussi la réponse
    // contre la source MongoDB avant pagination.
    { $match: { visibility: "public" } },
    { $set: { score: { $meta: "searchScore" }, searchHighlights: { $meta: "searchHighlights" } } },
    {
      $facet: {
        items: [
          { $sort: sortFor(sort) },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          {
            $project: {
              ownerId: 1, title: 1, description: 1, tags: 1, visibility: 1,
              duration: 1, hasCover: 1, originalName: 1, mimeType: 1, size: 1,
              createdAt: 1, score: 1, searchHighlights: 1, searchAuthorName: 1,
            },
          },
        ],
        total: [{ $count: "value" }],
      },
    },
  ]);
  return {
    items: (result?.items ?? []).map((item) => ({
      track: publicTrack(item),
      score: item.score,
      author: item.searchAuthorName ?? "",
      highlight: atlasHighlights(item.searchHighlights),
    })),
    total: result?.total?.[0]?.value ?? 0,
  };
}

function mongoFilter({ query, filters, ownerId }) {
  const filter = ownerId ? { ownerId } : { visibility: "public" };
  if (query) filter.$text = { $search: query };
  if (filters.dateFrom || filters.dateToExclusive) {
    filter.createdAt = {};
    if (filters.dateFrom) filter.createdAt.$gte = filters.dateFrom;
    if (filters.dateToExclusive) filter.createdAt.$lt = filters.dateToExclusive;
  }
  return filter;
}

function personalPrefixFilter({ query, filters, ownerId }) {
  const filter = { ownerId };
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length) {
    filter.$and = terms.map((term) => {
      const prefix = `(^|[^\\w])${escapeRegex(term)}`;
      return {
        $or: [
          { title: { $regex: prefix, $options: "i" } },
          { description: { $regex: prefix, $options: "i" } },
          { tags: { $regex: prefix, $options: "i" } },
        ],
      };
    });
  }
  if (filters.dateFrom || filters.dateToExclusive) {
    filter.createdAt = {};
    if (filters.dateFrom) filter.createdAt.$gte = filters.dateFrom;
    if (filters.dateToExclusive) filter.createdAt.$lt = filters.dateToExclusive;
  }
  return filter;
}

async function fallbackSearch({ query, filters, page, limit, sort, ownerId }) {
  const filter = mongoFilter({ query, filters, ownerId });
  const projection = query ? { score: { $meta: "textScore" } } : {};
  const cursor = Track.find(filter, projection)
    .select("ownerId title description tags visibility duration hasCover originalName mimeType size createdAt searchAuthorName")
    .skip((page - 1) * limit)
    .limit(limit);
  cursor.sort(query && sort === "relevance"
    ? { score: { $meta: "textScore" }, createdAt: -1 }
    : sortFor(sort));
  const [items, total] = await Promise.all([cursor.lean(), Track.countDocuments(filter)]);
  return {
    items: items.map((track) => ({
      track: publicTrack(track),
      score: track.score ?? 0,
      author: track.searchAuthorName ?? "",
      highlight: query ? makeHighlights(track, query) : {},
    })),
    total,
  };
}

async function recentPublic({ page, limit, filters }) {
  const filter = mongoFilter({ query: "", filters });
  const [items, total] = await Promise.all([
    Track.find(filter)
      .select("ownerId title description tags visibility duration hasCover originalName mimeType size createdAt searchAuthorName")
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Track.countDocuments(filter),
  ]);
  return {
    items: items.map((track) => ({ track: publicTrack(track), score: 0, author: track.searchAuthorName ?? "", highlight: {} })),
    total,
  };
}

export function createSearchRouter({ auth }) {
  const router = express.Router();

  router.get("/search", auth, async (req, res, next) => {
    const paging = readPaging(req.query);
    const filters = readFilters(req.query);
    const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const sort = normalizeSort(req.query.sort);
    if (!paging || !filters || (req.query.q !== undefined && typeof req.query.q !== "string") || query.length > 120) {
      return res.status(400).json({ message: "Paramètres de recherche invalides" });
    }
    try {
      if (!query) {
        const result = await recentPublic({ ...paging, filters });
        return res.json(envelope(result.items, paging.page, paging.limit, result.total, "recent"));
      }
      const result = await atlasSearch({ query, filters, ...paging, sort });
      return res.json(envelope(result.items, paging.page, paging.limit, result.total, "atlas"));
    } catch (error) {
      if (!isSearchIndexUnavailable(error)) {
        console.error("[search] Erreur Atlas Search", error);
        return next(error);
      }
      console.warn("[search] Index Atlas Search indisponible ; bascule vers MongoDB $text");
      try {
        const result = await fallbackSearch({ query, filters, ...paging, sort });
        return res.json(envelope(result.items, paging.page, paging.limit, result.total, "simplified"));
      } catch (fallbackError) {
        console.error("[search] Échec du mode MongoDB simplifié", fallbackError);
        return next(fallbackError);
      }
    }
  });

  router.get("/tracks/mine/search", auth, async (req, res, next) => {
    const paging = readPaging(req.query);
    const filters = readFilters(req.query);
    const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const sort = normalizeSort(req.query.sort);
    if (!paging || !filters || (req.query.q !== undefined && typeof req.query.q !== "string") || query.length > 120) {
      return res.status(400).json({ message: "Paramètres de recherche invalides" });
    }
    try {
      const ownerId = new mongoose.Types.ObjectId(req.auth.sub);
      const base = { filters, ownerId };
      const projection = query ? { score: { $meta: "textScore" } } : {};
      const textFilter = mongoFilter({ ...base, query });
      const prefixFilter = query ? personalPrefixFilter({ ...base, query }) : textFilter;
      const select = "ownerId title description tags visibility duration hasCover originalName mimeType size createdAt searchAuthorName";
      const [textItems, prefixItems] = await Promise.all([
        Track.find(textFilter, projection).select(select).lean(),
        query ? Track.find(prefixFilter).select(select).lean() : Promise.resolve([]),
      ]);
      const unique = new Map(textItems.map((track) => [String(track._id), track]));
      for (const track of prefixItems) {
        if (!unique.has(String(track._id))) unique.set(String(track._id), { ...track, score: 0 });
      }
      const items = [...unique.values()];
      items.sort((left, right) => {
        if (sort === "date") return new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
        if (sort === "title") return left.title.localeCompare(right.title);
        return (right.score ?? 0) - (left.score ?? 0)
          || new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
      });
      const total = items.length;
      const pageItems = items.slice((paging.page - 1) * paging.limit, paging.page * paging.limit);
      return res.json(envelope(pageItems.map(publicTrack), paging.page, paging.limit, total, "personal"));
    } catch (error) {
      console.error("[search] Erreur de recherche personnelle", error);
      return next(error);
    }
  });

  return router;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
