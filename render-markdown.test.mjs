import assert from 'node:assert/strict';
import { renderMarkdown } from './render-markdown.mjs';

assert.equal(renderMarkdown('1. First\n\n2. Second\n\n3. Third').html,
  '<ol><li>First</li><li>Second</li><li>Third</li></ol>');
assert.equal(renderMarkdown('3. Third\n\n4. Fourth').html,
  '<ol start="3"><li>Third</li><li>Fourth</li></ol>');
assert.equal(renderMarkdown('1. One\n\nA paragraph.\n\n1. Another').html,
  '<ol><li>One</li></ol>\n<p>A paragraph.</p>\n<ol><li>Another</li></ol>');
assert.equal(renderMarkdown('- One\n\n- Two\n\n# Heading').html,
  '<ul><li>One</li><li>Two</li></ul>\n<h2 id="section-1">Heading</h2>');

console.log('Markdown list numbering checks passed.');
