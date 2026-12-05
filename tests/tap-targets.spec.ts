import { test, expect, type Page } from '@playwright/test';

/**
 * Phone tap targets (DESIGN.md, "Phone tap targets"). Most of these links use
 * an invisible hit area, so the visible box says nothing: each target is
 * measured by asking which element a tap lands on across a 44x44 square
 * centred on it. Inline links in running text are exempt (WCAG 2.5.8).
 */
const ROUTES = [
  '/',
  '/work',
  '/about',
  '/work/veflo-trace',
  '/work/internal-platform',
  '/work/pitchcraft-v1-kaggle',
  '/work/pitchcraft-v2-world-series',
  '/qa-nonexistent-404',
];

const TARGETS = [
  '.monogram',
  '.foot-mark',
  '.mobile-nav-menu.open a',
  '.btn',
  '.eyebrow a',
  '.foot-center a',
  '.foot-socials a',
  'a.ghost-link',
  '.case-sources a',
  '.not-found-home',
  '.theme-toggle',
  '.mobile-menu-toggle',
].join(', ');

test.use({ contextOptions: { reducedMotion: 'reduce' } });

/** Returns one line per target that fails, so a failure names every element. */
async function measure(page: Page) {
  return page.evaluate((selector) => {
    const failures: string[] = [];
    const els = [...document.querySelectorAll<HTMLElement>(selector)].filter(
      (el) => el.getClientRects().length > 0,
    );
    const name = (el: Element) => `${el.className || el.tagName} "${el.textContent?.trim().slice(0, 40)}"`;

    for (const el of els) {
      // Scroll the window only: scrollIntoView would also scroll the hero's
      // overflow-hidden box and shift what is being measured.
      const top = el.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({ top: el.closest('header') ? 0 : top - innerHeight / 2, behavior: 'instant' });
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      // Edge midpoints at the full 44px; corners pulled in to clear the radius.
      const points = [
        [0, 0], [-21.5, 0], [21.5, 0], [0, -21.5], [0, 21.5],
        [-18, -18], [18, -18], [-18, 18], [18, 18],
      ];
      const missed = points.some(
        ([dx, dy]) => document.elementFromPoint(cx + dx, cy + dy)?.closest('a, button') !== el,
      );
      if (missed) failures.push(`under 44x44: ${name(el)} (box ${r.width.toFixed(1)}x${r.height.toFixed(1)})`);
      // Filled buttons must look 44px tall too, not only tap like it.
      if (el.matches('.btn-primary') && r.height < 44) failures.push(`primary button ${r.height}px tall`);
    }

    // No two hit areas may overlap. A hit area is the box plus its ::after.
    window.scrollTo({ top: 0, behavior: 'instant' });
    const areas = els.map((el) => {
      const r = el.getBoundingClientRect();
      const after = getComputedStyle(el, '::after');
      const expanded = after.content !== 'none' && after.position === 'absolute';
      const w = Math.max(r.width, expanded ? parseFloat(after.width) : 0);
      const h = Math.max(r.height, expanded ? parseFloat(after.height) : 0);
      const x = r.left + (r.width - w) / 2;
      const y = r.top + (r.height - h) / 2;
      return { el, x, y, right: x + w, bottom: y + h };
    });
    areas.forEach((a, i) => {
      for (const b of areas.slice(i + 1)) {
        if (a.x < b.right - 0.5 && b.x < a.right - 0.5 && a.y < b.bottom - 0.5 && b.y < a.bottom - 0.5) {
          failures.push(`overlap: ${name(a.el)} and ${name(b.el)}`);
        }
      }
    });

    return { count: els.length, failures };
  }, TARGETS);
}

for (const width of [375, 430]) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    for (const route of ROUTES) {
      test(`tap targets are at least 44x44 on ${route}`, async ({ page }) => {
        await page.goto(route);
        const { count, failures } = await measure(page);
        expect(count).toBeGreaterThan(0);
        expect(failures).toEqual([]);
      });
    }

    test('mobile drawer links are at least 44x44', async ({ page }) => {
      await page.goto('/about');
      await page.getByRole('button', { name: 'Open navigation menu' }).click();
      await expect(page.locator('.mobile-nav-menu.open a')).toHaveCount(3);
      const { failures } = await measure(page);
      expect(failures).toEqual([]);
    });
  });
}
