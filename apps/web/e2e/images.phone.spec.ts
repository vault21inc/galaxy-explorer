import { readFile } from 'node:fs/promises';
import { expect, test, type APIRequestContext } from './test.ts';
import { getJson } from './api.ts';
import { waitForFirstFrame, waitForIdle } from './test-hooks.ts';

/**
 * The image viewer on a phone (D-64): a tap on a picture in the details sheet fills the screen
 * with it, and the reader can go to the next one and close it again. Runs in the phone
 * projects.
 */

const plain = (source: string) => ({ format: 'plain', source, spoiler: false });

async function setUp(request: APIRequestContext) {
  const slug = `pics-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
  const post = async (url: string, data: object) => {
    const response = await request.post(url, { data });
    expect(response.ok(), await response.text()).toBe(true);
    return ((await response.json()) as { data: { id: string } }).data.id;
  };
  const universeId = await post('/api/v1/universes', { slug, name: plain('Pictures') });
  const mapId = await post(`/api/v1/universes/${universeId}/maps`, {
    slug: 'main',
    name: plain('Main'),
  });
  const id = await post(`/api/v1/maps/${mapId}/objects`, {
    name: plain('Corvid'),
    baseType: 'system',
    x: 0,
    y: 0,
    z: 0,
  });
  const universe = (await getJson(request, `/api/v1/objects/${id}`)) as {
    data: { universeId: string };
  };
  for (const [at, path] of ['e2e/fixtures/nebula.png', 'e2e/fixtures/surface-map.png'].entries()) {
    const uploaded = await request.post(`/api/v1/universes/${universe.data.universeId}/assets`, {
      multipart: {
        file: {
          name: `picture-${String(at)}.png`,
          mimeType: 'image/png',
          buffer: await readFile(path),
        },
      },
    });
    expect(uploaded.ok(), await uploaded.text()).toBe(true);
    const asset = ((await uploaded.json()) as { data: { id: string } }).data;
    const attached = await request.post(`/api/v1/entities/${id}/images`, {
      data: { assetId: asset.id, role: at === 0 ? 'cover' : 'gallery' },
    });
    expect(attached.ok(), await attached.text()).toBe(true);
  }
  return { url: `/u/${slug}/main?select=${id}`, id };
}

test('a tapped picture fills the screen, and closes back to the sheet (D-64)', async ({ page }) => {
  const s = await setUp(page.request);
  await page.goto(s.url);
  await waitForFirstFrame(page);
  await waitForIdle(page, 500);
  const details = page.getByRole('complementary', { name: 'Details' });
  // Chosen from a link, the sheet opens at half, with the cover in it.
  const open = details.getByRole('button', { name: 'View full size' }).first();
  if (!(await open.isVisible())) {
    await details.getByRole('button', { name: 'Expand details' }).tap();
  }
  await open.tap();

  const viewer = page.getByTestId('image-viewer');
  await expect(page.getByRole('dialog', { name: 'Image 1 of 2' })).toBeVisible();
  // It covers the whole screen.
  const box = await viewer.boundingBox();
  const size = page.viewportSize();
  expect(box && size && box.width >= size.width - 1 && box.height >= size.height - 1).toBe(true);

  await page.getByRole('button', { name: 'Next image' }).tap();
  await expect(page.getByRole('dialog', { name: 'Image 2 of 2' })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).tap();
  await expect(viewer).toHaveCount(0);
  await expect(details).toBeVisible();
  expect(await page.evaluate(() => window.__GE_TEST__?.selectedIds() ?? [])).toEqual([s.id]);
});
