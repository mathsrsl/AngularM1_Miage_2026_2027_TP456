import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** Validates comma-separated tags against the backend upload contract. */
export const trackTagsValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value = typeof control.value === 'string' ? control.value : '';
  const tags = value
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);

  if (tags.length > 10) return { tooManyTags: true };
  if (tags.some((tag) => tag.length > 30)) return { tagTooLong: true };
  return null;
};
