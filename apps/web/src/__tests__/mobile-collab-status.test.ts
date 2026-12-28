import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = path.dirname(fileURLToPath(import.meta.url));
const css = fs.readFileSync(path.join(here, '../styles/zen-modules/collab-status.css'), 'utf8');
const marker = '@media (max-width: 640px), (hover: none) and (pointer: coarse)';
const mobileMedia = css.slice(css.indexOf(marker));

describe('mobile collaboration session widget', () => {
  it('keeps the editable name input at 16px to avoid iOS focus zoom', () => {
    expect(css).toContain(marker);
    expect(mobileMedia).toMatch(/\.collab-status-name-input\s*\{[^}]*font-size:\s*16px/i);
  });

  it('gives the pill, card and guest actions 44px touch targets on phones', () => {
    expect(mobileMedia).toMatch(/\.collab-status-pill\s*\{[^}]*min-height:\s*44px/i);
    expect(mobileMedia).toMatch(/\.collab-status-collapse,\s*\n?\s*\.collab-status-copy\s*\{[^}]*min-width:\s*44px[^}]*min-height:\s*44px/i);
    expect(mobileMedia).toMatch(/\.collab-status-save,\s*\n?\s*\.collab-status-reconnect,\s*\n?\s*\.collab-status-follow,\s*\n?\s*\.collab-status-stop\s*\{[^}]*min-height:\s*44px/i);
    expect(mobileMedia).toMatch(/\.collab-status-name-display\s*\{[^}]*min-height:\s*44px/i);
  });
});
