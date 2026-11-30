import '../../../test-setup';
import { describe, expect, it } from 'vitest';
import { FormControl } from '@angular/forms';
import { trackTagsValidator } from './track-upload.validators';

describe('trackTagsValidator', () => {
  it('accepts empty tags and at most ten trimmed tags of 30 characters', () => {
    const control = new FormControl('', { nonNullable: true });
    expect(trackTagsValidator(control)).toBeNull();

    control.setValue(Array.from({ length: 10 }, () => 'x'.repeat(30)).join(', '));
    expect(trackTagsValidator(control)).toBeNull();
  });

  it('rejects more than ten tags and tags longer than 30 characters', () => {
    const control = new FormControl('', { nonNullable: true });
    control.setValue(Array.from({ length: 11 }, (_, index) => `tag${index}`).join(','));
    expect(trackTagsValidator(control)).toEqual({ tooManyTags: true });

    control.setValue('x'.repeat(31));
    expect(trackTagsValidator(control)).toEqual({ tagTooLong: true });
  });
});
