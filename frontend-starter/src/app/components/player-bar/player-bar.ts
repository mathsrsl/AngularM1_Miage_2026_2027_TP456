import { Component, inject, signal } from '@angular/core';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { PlayerService, RepeatMode } from '../../shared/services/player.service';
import { AudioVisualizerComponent } from '../audio-visualizer/audio-visualizer';
import { EqualizerPanelComponent } from '../equalizer-panel/equalizer-panel';
import { EqualizerService } from '../../shared/services/equalizer.service';

/** Libellés du bouton de répétition (L5). */
const REPEAT_LABELS: Record<RepeatMode, string> = {
  off: 'Répétition : aucune',
  all: 'Répétition : toute la liste',
  one: 'Répétition : morceau en cours',
};

/** Lecteur fixe en bas de l'écran (L1, L2), file d'attente (L3), modes (L4, L5) et raccourcis (L6). */
@Component({
  selector: 'app-player-bar',
  imports: [CdkDropList, CdkDrag, CdkDragHandle, AudioVisualizerComponent, EqualizerPanelComponent],
  templateUrl: './player-bar.html',
  styleUrl: './player-bar.css',
  host: {
    // L6 : la barre est présente sur toutes les pages, les raccourcis aussi.
    '(document:keydown)': 'onKeydown($event)',
  },
})
export class PlayerBarComponent {
  readonly player = inject(PlayerService);
  readonly queueOpen = signal(false);
  readonly visualizerOpen = signal(false);
  readonly equalizerOpen = signal(false);
  /**
   * E6 : le service est créé dès l'affichage du lecteur, pour que les réglages
   * sauvegardés soient appliqués même si le panneau de l'égaliseur n'est jamais ouvert.
   */
  private readonly equalizer = inject(EqualizerService);

  repeatLabel(): string {
    return REPEAT_LABELS[this.player.repeat()];
  }

  onKeydown(event: KeyboardEvent): void {
    if (this.player.handleShortcut(event)) event.preventDefault();
  }

  /** Barre de progression : l'utilisateur clique ou fait glisser le curseur. */
  onSeek(event: Event): void {
    this.player.seek(Number((event.target as HTMLInputElement).value));
  }

  onVolume(event: Event): void {
    this.player.setVolume(Number((event.target as HTMLInputElement).value));
  }

  /** Glisser-déposer dans la file : le service déplace le morceau. */
  onDrop(event: CdkDragDrop<unknown>): void {
    this.player.move(event.previousIndex, event.currentIndex);
  }

  /** Affiche des secondes sous la forme m:ss. */
  formatTime(seconds: number): string {
    const total = Math.floor(seconds || 0);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }
}
