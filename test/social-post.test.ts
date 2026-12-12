import { describe, expect, it } from 'vitest';
import { changelogSection, firstSentence, postDate, postText, splitMarkdown } from '../scripts/social-post.mjs';

const CHANGELOG = `# Changelog

## [Unreleased]

## [1.2.0] - 2026-12-20

Faster printing. Second sentence.

### Added

- **Bold** item with \`code\` and a [link](https://example.com).
  Continued line.

## [1.1.0] - 2026-12-15

Older.

[1.2.0]: https://example.com
`;

describe('social post draft', () => {
  it('takes one version section, without the next section or link definitions', () => {
    const section = changelogSection(CHANGELOG, '1.2.0');
    expect(section.startsWith('Faster printing.')).toBe(true);
    expect(section).not.toContain('Older');
    expect(changelogSection(CHANGELOG, '1.1.0')).toBe('Older.');
    expect(() => changelogSection(CHANGELOG, '9.9.9')).toThrow('no section');
  });

  it('builds the post from the intro and the list items, without Markdown', () => {
    const post = postText(splitMarkdown(changelogSection(CHANGELOG, '1.2.0')), '1.2.0');
    expect(post.lead).toBe('Faster printing');
    expect(post.long).toContain('• Bold item with code and a link. Continued line.');
    expect(post.long.trim().endsWith('#Notion #PDF #OpenSource #Documentation')).toBe(true);
    expect(post.short).toContain('1.2.0: Faster printing.');
  });

  it('cuts the first sentence at a full stop followed by a capital', () => {
    expect(firstSentence('Use e.g. this. Then that.')).toBe('Use e.g. this');
  });

  it('schedules tomorrow, or three days after the latest post', () => {
    expect(postDate('2026-12-12', null)).toBe('2026-12-13');
    expect(postDate('2026-12-12', '2026-12-01')).toBe('2026-12-13');
    expect(postDate('2026-12-12', '2026-12-12')).toBe('2026-12-15');
    expect(postDate('2026-12-30', '2026-12-30')).toBe('2027-01-02');
  });
});
