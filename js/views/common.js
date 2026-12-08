import { esc } from '../utils.js';
import { icon } from '../icons.js';

export function insightCard(i) {
  const tag = i.href ? 'a' : i.act ? 'button' : 'div';
  const attrs = i.href ? `href="${i.href}"` : i.act ? `type="button" data-act="${i.act}" data-id="${esc(i.id || '')}"` : '';
  return `<${tag} class="insight tone-${i.tone}" ${attrs}>
    <span class="insight-emoji">${i.emoji}</span>
    <span class="grow"><b>${esc(i.title)}</b><small>${esc(i.text)}</small></span>
    ${i.href || i.act ? icon('right', 18, 'muted') : ''}</${tag}>`;
}

export function insightsBlock(list, title = 'Suggestions') {
  if (!list.length) return '';
  return `<section class="section"><h2 class="section-title">${icon('bulb', 18)} ${esc(title)}</h2>
    <div class="stack">${list.map(insightCard).join('')}</div></section>`;
}

export function subnav(items, current) {
  return `<nav class="subnav">${items
    .map(([href, label, key]) => `<a href="${href}" class="${key === current ? 'on' : ''}">${label}</a>`)
    .join('')}</nav>`;
}

export const budgetNav = (cur) =>
  subnav(
    [
      ['#/budget', 'Plans', 'plans'],
      ['#/budget/month', 'This month', 'month'],
      ['#/budget/compare', 'Compare', 'compare'],
      ['#/prices', 'Prices', 'prices'],
    ],
    cur
  );
