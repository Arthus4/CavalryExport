import { readFileSync } from 'node:fs';
const labelPalettes = JSON.parse(
  readFileSync(new URL('./label-palettes.json', import.meta.url), 'utf8'),
);
import { randomUUID } from 'node:crypto';

export class InputError extends Error {}
const fail = (message) => {
  throw new InputError(message);
};
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
function keys(value, allowed) {
  if (!record(value) || Object.keys(value).some((k) => !allowed.includes(k)))
    fail('Unknown property or invalid object.');
}
function string(value, max = 200) {
  if (typeof value !== 'string' || value.length > max) fail('Invalid or overlong text.');
  return value;
}

// Author-owned manifest. A client can submit values, never mappings or graphics.
export function importTemplate(body) {
  keys(body, ['name', 'filename', 'source', 'duration', 'inputs', 'assets']);
  const name = string(body.name).trim();
  const filename = string(body.filename);
  if (!name || !/\.(cv|cav)$/i.test(filename)) fail('Choose a Cavalry .cv or .cav file.');
  const source = string(body.source, 28_000_000);
  if (!source || source.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(source))
    fail('Empty file or invalid encoding.');
  let scene;
  try {
    scene = JSON.parse(Buffer.from(source, 'base64').toString('utf8'));
  } catch {
    fail('The file must be a recent Cavalry .cv JSON scene.');
  }
  if (
    !record(scene) ||
    scene.resourceType !== 'cavalry.scenefile' ||
    !Array.isArray(scene.nodes) ||
    !scene.nodes.some((n) => n?.nodeId === scene.activeComp)
  )
    fail('Invalid Cavalry scene.');
  if (!Number.isFinite(body.duration) || body.duration < 0.5 || body.duration > 600)
    fail('Duration must be between 0.5 and 600 seconds.');
  if (!Array.isArray(body.inputs) || body.inputs.length > 50) fail('Maximum 50 exposed fields.');
  const ids = new Set(),
    paths = new Set();
  const inputs = body.inputs.map((input) => {
    keys(input, ['id', 'label', 'node', 'attribute', 'default']);
    const id = string(input.id, 60);
    if (
      !/^[a-z][a-z0-9_]*$/.test(id) ||
      ['constructor', 'prototype', '__proto__'].includes(id) ||
      ids.has(id)
    )
      fail('Invalid or duplicate field identifier.');
    const node = string(input.node, 100);
    if (!/^textShape#\d+$/.test(node) || input.attribute !== 'text' || paths.has(node))
      fail('Only one text attribute per Text Shape is supported.');
    if (!scene.nodes.some((n) => n?.nodeId === node && n?.nodeType === 'textShape'))
      fail('Text layer missing from file: ' + node);
    ids.add(id);
    paths.add(node);
    const label = string(input.label).trim();
    if (!label) fail('A label is required.');
    return {
      id,
      label,
      node,
      attribute: 'text',
      default: string(input.default, 5000),
    };
  });
  if (!Array.isArray(body.assets || []) || (body.assets || []).length > 100)
    fail('Maximum 100 assets.');
  const names = new Set();
  const assets = (body.assets || []).map((asset) => {
    keys(asset, ['filename', 'source']);
    const filename = string(asset.filename);
    if (
      !/^[^\\/]+\.(png|jpg|jpeg|webp|svg|csv|ttf|otf|woff|woff2)$/i.test(filename) ||
      filename.includes('..') ||
      names.has(filename)
    )
      fail('Invalid or duplicate asset filename.');
    names.add(filename);
    const source = string(asset.source, 28_000_000);
    if (!source || source.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(source))
      fail('Invalid asset.');
    return { filename, source };
  });
  return {
    id: randomUUID(),
    name,
    filename,
    source,
    assets,
    duration: body.duration,
    inputs,
  };
}

export function publicTemplate(template) {
  return {
    id: template.id,
    name: template.name,
    duration: template.duration,
    metadata: template.metadata,
    versionDate: template.versionDate,
    templateVersion: template.templateVersion,
    templateFamily: template.templateFamily,
    folder: template.folder,
    color: template.color,
    folderColor: template.folderColor,
    fields: template.inputs.map((f) => ({
      id: f.id,
      label: f.label,
      type: 'text',
      value: f.default,
    })),
  };
}

export function customize(template, body) {
  keys(body, ['values']);
  const values = body.values;
  keys(
    values,
    template.inputs.map((f) => f.id),
  );
  const changes = template.inputs.map((f) => ({
    node: f.node,
    attribute: f.attribute,
    value: Object.hasOwn(values, f.id) ? string(values[f.id], 5000) : f.default,
  }));
  // JSON serialization keeps quotes, newlines and JavaScript-like text inert.
  const script =
    '// Ouvrir le template original dans Cavalry, puis exécuter dans le JavaScript Editor.\n' +
    '(function () {\n  var changes = ' +
    JSON.stringify(changes, null, 2) +
    ';\n' +
    '  changes.forEach(function (c) {\n    if (typeof api.get(c.node, c.attribute) !== "string") throw new Error("Attribut texte introuvable : " + c.node);\n  });\n' +
    '  changes.forEach(function (c) { api.set(c.node, {text: c.value}); });\n})();\n';
  return {
    templateId: template.id,
    values: Object.fromEntries(template.inputs.map((f, i) => [f.id, changes[i].value])),
    script,
  };
}

export function sceneCompositions(template) {
  const scene = JSON.parse(Buffer.from(template.source, 'base64').toString('utf8'));
  const nodes = new Map(scene.nodes.map((n) => [n.nodeId, n]));
  const children = new Map((scene.nodeMeta || []).map((n) => [n.nodeId, n.children || []]));
  const found = [],
    visited = new Set();
  function visit(id, folders, folderColor) {
    if (visited.has(id)) return;
    visited.add(id);
    const node = nodes.get(id);
    if (!node) return;
    const name = node.attributes?.niceName?.value || id;
    const colorId = node.attributes?.colorId?.value;
    const palette = Object.hasOwn(labelPalettes, scene.labelColors)
      ? labelPalettes[scene.labelColors]
      : null;
    const color = Number.isInteger(colorId) ? palette?.[colorId] : undefined;
    if (node.nodeType === 'compNode') {
      const descendants = new Set();
      function collect(id) {
        if (descendants.has(id)) return;
        descendants.add(id);
        for (const child of children.get(id) || []) collect(child);
      }
      collect(id);
      const inputs = template.inputs.filter((f) => descendants.has(f.node));
      for (const exposed of scene.controlCenter?.[id]?.attributes || []) {
        const match = /^((?:textShape)#\d+)\.text$/.exec(exposed.path);
        const target = match && nodes.get(match[1]);
        if (
          !target ||
          target.nodeType !== 'textShape' ||
          inputs.some((f) => f.node === target.nodeId)
        )
          continue;
        const value = target.attributes?.text?.value;
        const text = typeof value === 'string' ? value : value?.text || '';
        if (typeof text !== 'string' || text.length > 5000) fail('Invalid exposed text.');
        let fieldId = 'cavalry_text_' + target.nodeId.split('#')[1];
        while (inputs.some((f) => f.id === fieldId)) fieldId += '_';
        inputs.push({
          id: fieldId,
          label: String(target.attributes?.niceName?.value || 'Texte'),
          node: target.nodeId,
          attribute: 'text',
          default: text,
        });
      }
      if (inputs.length > 50) fail('Maximum 50 exposed fields per composition.');
      found.push({
        ...template,
        id: id === scene.activeComp ? template.id : template.id + '-c' + id.split('#')[1],
        compositionId: id,
        name,
        folder: folders.join(' / '),
        color,
        folderColor,
        inputs,
      });
      return;
    }
    if (node.nodeType === 'assetGroup') {
      folders = [...folders, name];
      folderColor = color ?? folderColor;
    }
    if (node.nodeType === 'asset' || node.nodeType === 'assetGroup')
      for (const child of children.get(id) || []) visit(child, folders, folderColor);
  }
  for (const node of scene.nodes) if (node.nodeType === 'asset') visit(node.nodeId, []);
  for (const node of scene.nodes) if (node.nodeType === 'compNode') visit(node.nodeId, []);
  return found;
}

export function templatesForAccount(templates, user, owner) {
  return new Map(
    [...templates].filter(([, t]) => !!user && (user === owner || t.account === user)),
  );
}
