import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Renderer } from '../server/renderer.mjs';
test(
  'rendering a second Cavalry layer preserves the first layer pixels',
  { timeout: 120000 },
  async () => {
    const source = (
      await readFile(new URL('./fixtures/text-animation.cv', import.meta.url))
    ).toString('base64');
    const renderer = new Renderer({ outputDir: 'data/exports' });
    const result = await renderer.withPage((page) =>
      page.evaluate(async (source) => {
        const { openScene } = await import('/cavalry/session.js');
        const a = document.createElement('canvas'),
          b = document.createElement('canvas');
        document.body.append(a, b);
        const first = await openScene(a, { source, inputs: [] }),
          second = await openScene(b, { source, inputs: [] });
        try {
          first.render(first.metadata.start + 5);
          const before = a.toDataURL();
          for (let frame = 0; frame < 4; frame++) {
            second.render(second.metadata.start + frame);
            await new Promise(requestAnimationFrame);
          }
          const retained = before === a.toDataURL();
          second.render(second.metadata.start + 5);
          const other = b.toDataURL();
          first.render(first.metadata.start + 10);
          await new Promise(requestAnimationFrame);
          return {
            retained,
            secondRetained: other === b.toDataURL(),
            changed: before !== a.toDataURL(),
          };
        } finally {
          second.dispose();
          first.dispose();
        }
      }, source),
    );
    assert.deepEqual(result, {
      retained: true,
      secondRetained: true,
      changed: true,
    });
  },
);
