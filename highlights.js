'use strict';

const TrainingNotes = (() => {
  const clean = text => String(text ?? '').replace(/\s+/g, ' ').trim();
  const punctuation = text => (text.match(/\p{P}/gu) || []).join('');

  function offset(root, node, index) {
    const prefix = root.ownerDocument.createRange();
    prefix.selectNodeContents(root);
    prefix.setEnd(node, index);
    return prefix.toString().length;
  }

  function fragment(answer, start, end) {
    const raw = answer.slice(start, end);
    const text = clean(raw);
    return text ? {text, start:start+raw.length-raw.trimStart().length, end:start+raw.trimEnd().length} : null;
  }

  function capture(root, range) {
    if (!root?.contains(range.commonAncestorContainer)) return null;
    const start = offset(root, range.startContainer, range.startOffset);
    const end = offset(root, range.endContainer, range.endOffset);
    return fragment(root.textContent, start, end);
  }

  function position(answer, part) {
    const text = clean(part.text);
    if (!text) return null;
    if (Number.isInteger(part.start) && Number.isInteger(part.end) &&
        part.start >= 0 && part.end <= answer.length && part.end > part.start &&
        clean(answer.slice(part.start, part.end)) === text) {
      return [part.start, part.end];
    }
    // Old records stored quotes, without their positions.
    const start = answer.indexOf(text);
    if (start >= 0) return [start, start + text.length];
    const pattern = text.split(' ').map(term => term.replace(/[.*+?^\${}()|[\]\\]/g, '\\$&')).join('\\s*');
    const match = new RegExp(pattern, 'u').exec(answer);
    return match ? [match.index, match.index + match[0].length] : null;
  }

  function ranges(answer, parts) {
    const matches = parts.map(part => position(answer, part)).filter(Boolean).sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const [start, end] of matches) {
      const prior = merged.at(-1);
      if (prior && start <= prior[1]) prior[1] = Math.max(prior[1], end);
      else merged.push([start, end]);
    }
    return merged;
  }

  function toggle(answer, parts, quote) {
    const {start, end} = fragment(answer, quote.start, quote.end) || quote;
    const removing = ranges(answer, parts).some(([from,to]) => from <= start && to >= end);
    if (!removing) return {removing, parts:[...parts, quote]};
    // Several saved selections may cover the same visible mark.
    const remaining = parts.flatMap(part => {
      const pos = position(answer, part);
      if (!pos || pos[1] <= start || pos[0] >= end) return [part];
      const ends = [];
      if (pos[0] < start) ends.push(fragment(answer, pos[0], start));
      if (pos[1] > end) ends.push(fragment(answer, end, pos[1]));
      return ends.filter(Boolean).map(text => ({...part, ...text, full:false}));
    });
    return {removing, parts:remaining};
  }

  function excerpt(answer, parts) {
    const selected = ranges(answer, parts);
    const unmatched = [...new Set(parts.filter(part => !position(answer, part)).map(part => clean(part.text)))];
    let end = 0;
    let text = '';
    for (const [from, to] of selected) {
      text += punctuation(answer.slice(end, from));
      if (end > 0 && end !== from) text += ' ';
      text += clean(answer.slice(from, to));
      end = to;
    }
    if (selected.length) text += punctuation(answer.slice(end));
    return [text, ...unmatched].filter(Boolean).join(' ');
  }

  function paint(root, selected) {
    const doc = root.ownerDocument;
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let start = 0;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      nodes.push([node, start]);
      start += node.length;
    }
    for (const [node, start] of nodes.reverse()) {
      let limit = node.length;
      for (const [lo, hi] of [...selected].reverse()) {
        const from = Math.max(0, lo - start);
        const to = Math.min(limit, hi - start);
        if (to <= from) continue;
        const range = doc.createRange();
        range.setStart(node, from);
        range.setEnd(node, to);
        const span = doc.createElement('span');
        span.className = 'xw-highlight';
        range.surroundContents(span);
        limit = from;
      }
    }
  }

  function text(html) {
    const template = document.createElement('template');
    template.innerHTML = html;
    return template.content.textContent;
  }

  function frequency(value) {
    return Number.isSafeInteger(value) && value > 0 ? value : 0;
  }

  function findNotes(rows, query, highFirst) {
    const normalize = value => value.normalize('NFKC').toLowerCase();
    const words = normalize(query).trim().split(/\s+/).filter(Boolean);
    const matches = words.length ? rows.filter(({question, body}) => {
      const fields = [question, body].map(value => normalize(value).replace(/\s+/g, ''));
      return words.every(word => fields.some(field => field.includes(word)));
    }) : [...rows];
    if (highFirst) matches.sort((a, b) => frequency(b.note.frequency) - frequency(a.note.frequency));
    return matches;
  }

  function markdown(entries) {
    return entries.map(({question, body}) => '## ' + question.replace(/\r?\n/g, ' ') + '\n\n' + body).join('\n\n');
  }

  function download(markdown, name) {
    const url = URL.createObjectURL(new Blob([markdown], {type:'text/markdown;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  return {clean, offset, fragment, capture, position, ranges, toggle, excerpt, paint, text, frequency, findNotes, markdown, download};
})();
