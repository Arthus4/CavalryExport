import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sceneCompositions, publicTemplate } from '../server/templates.mjs';
test('Cavalry folder and composition labels retain their palette colors', () => {
  const scene = {
    activeComp: 'compNode#1',
    labelColors: 'Pastel',
    nodes: [
      { nodeId: 'asset#1', nodeType: 'asset' },
      {
        nodeId: 'assetGroup#1',
        nodeType: 'assetGroup',
        attributes: { niceName: { value: 'Title' }, colorId: { value: 2 } },
      },
      {
        nodeId: 'compNode#1',
        nodeType: 'compNode',
        attributes: { colorId: { value: 3 } },
      },
    ],
    nodeMeta: [
      { nodeId: 'asset#1', children: ['assetGroup#1'] },
      { nodeId: 'assetGroup#1', children: ['compNode#1'] },
    ],
  };
  const template = {
    id: 'test',
    inputs: [],
    source: Buffer.from(JSON.stringify(scene)).toString('base64'),
  };
  const result = publicTemplate(sceneCompositions(template)[0]);
  assert.equal(result.folderColor, '#ffeb7d');
  assert.equal(result.color, '#c8d2a3');
  scene.labelColors = 'Missing';
  template.source = Buffer.from(JSON.stringify(scene)).toString('base64');
  assert.equal(sceneCompositions(template)[0].color, undefined);
});
