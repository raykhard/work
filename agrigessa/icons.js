// Product icons: flat SVGs drawn on a 48×48 grid. window.AgriIcons in the
// browser, module.exports in Node.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AgriIcons = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const G = '#3F8A3A', G2 = '#6BA539', BR = '#6B4A2B';
  const leaf = (x, y, r, c) => `<path d="M${x} ${y}c3-6 9-8 14-6-3 6-9 8-14 6z" fill="${c || G}" transform="rotate(${r || 0} ${x} ${y})"/>`;
  const ICONS = {
    plantain: { label: 'Plantain / matooke', svg: `<path d="M9 13l6-4" stroke="${BR}" stroke-width="4" stroke-linecap="round"/><g fill="none" stroke-linecap="round" stroke-width="6"><path d="M14 12c0 12 7 21 21 25" stroke="#5E8F2E"/><path d="M15 11c4 10 12 16 24 17" stroke="#7FAE3B"/><path d="M15 10c6 7 14 10 24 9" stroke="#9BC24F"/></g>` },
    banana: { label: 'Banana', svg: `<path d="M11 15c2 14 13 22 28 20" fill="none" stroke="#F2C230" stroke-width="9" stroke-linecap="round"/><path d="M14 22c4 7 11 11 21 11" fill="none" stroke="#D9A61A" stroke-width="2" stroke-linecap="round"/><path d="M8 12l5 4" stroke="${BR}" stroke-width="4" stroke-linecap="round"/>` },
    mango: { label: 'Mango', svg: `<ellipse cx="23" cy="28" rx="15" ry="12" transform="rotate(-30 23 28)" fill="#F5A623"/><ellipse cx="18" cy="32" rx="8" ry="6" transform="rotate(-30 18 32)" fill="#E86A33" opacity=".55"/>${leaf(29, 14, -10)}<path d="M28 15l-2 3" stroke="${BR}" stroke-width="2.5" stroke-linecap="round"/>` },
    avocado: { label: 'Avocado', svg: `<path d="M24 5c-7 0-10 9-12 17-3 10 3 21 12 21s15-11 12-21C34 14 31 5 24 5z" fill="#2F5E22"/><path d="M24 10c-5 0-7 7-9 13-2 8 3 16 9 16s11-8 9-16c-2-6-4-13-9-13z" fill="#CFE08A"/><circle cx="24" cy="29" r="6.5" fill="#8A5A2B"/><circle cx="22" cy="27" r="2" fill="#A97546"/>` },
    orange: { label: 'Orange', svg: `<circle cx="24" cy="27" r="16" fill="#F28C28"/><circle cx="19" cy="22" r="4" fill="#F7B05B" opacity=".7"/>${leaf(25, 11, -20)}<circle cx="24" cy="12" r="1.8" fill="${BR}"/>` },
    pineapple: { label: 'Pineapple', svg: `<path d="M24 19l-9-15 7 5 2-8 2 8 7-5z" fill="${G}"/><ellipse cx="24" cy="31" rx="13" ry="14" fill="#E3A82B"/><path d="M13 24l20 16M12 32l14 12M19 18l17 14M35 24L15 40M36 32L22 44M29 18L12 31" stroke="#B9801A" stroke-width="1.7"/>` },
    watermelon: { label: 'Watermelon', svg: `<path d="M5 18a19 19 0 0 0 38 0z" fill="${G}"/><path d="M8 18a16 16 0 0 0 32 0z" fill="#F2F0D8"/><path d="M10 18a14 14 0 0 0 28 0z" fill="#E5484D"/><g fill="#2A1F1A"><ellipse cx="18" cy="23" rx="1.3" ry="2"/><ellipse cx="24" cy="26" rx="1.3" ry="2"/><ellipse cx="30" cy="23" rx="1.3" ry="2"/><ellipse cx="21" cy="29" rx="1.3" ry="2"/><ellipse cx="27" cy="29" rx="1.3" ry="2"/></g>` },
    papaya: { label: 'Pawpaw / papaya', svg: `<ellipse cx="24" cy="25" rx="13" ry="18" transform="rotate(25 24 25)" fill="#7FAE3B"/><ellipse cx="24" cy="25" rx="10" ry="15" transform="rotate(25 24 25)" fill="#F59B42"/><ellipse cx="25" cy="27" rx="4" ry="8" transform="rotate(25 25 27)" fill="#2A1F1A"/>` },
    passion: { label: 'Passion fruit', svg: `<circle cx="24" cy="27" r="15" fill="#5B2A5E"/><g fill="#8E5A92"><circle cx="18" cy="22" r="1.5"/><circle cx="28" cy="20" r="1.2"/><circle cx="31" cy="30" r="1.5"/><circle cx="20" cy="33" r="1.2"/></g><path d="M24 12V7" stroke="${G}" stroke-width="3" stroke-linecap="round"/>${leaf(24, 9, -30)}` },
    lemon: { label: 'Lemon / lime', svg: `<path d="M6 26c3-9 11-14 18-14s15 5 18 14c-3 9-11 13-18 13S9 35 6 26z" fill="#F4D03F"/><path d="M6 26l-2 0M42 26l2 0" stroke="#E0B81F" stroke-width="4" stroke-linecap="round"/><ellipse cx="18" cy="22" rx="5" ry="2.5" fill="#FBE68A"/>` },
    apple: { label: 'Apple', svg: `<path d="M24 16c-4-3-15-3-15 10 0 9 6 17 11 17 2 0 3-1 4-1s2 1 4 1c5 0 11-8 11-17 0-13-11-13-15-10z" fill="#D93A2B"/><path d="M24 16c0-4 1-7 3-9" stroke="${BR}" stroke-width="2.5" fill="none" stroke-linecap="round"/>${leaf(26, 12, -15)}<ellipse cx="16" cy="24" rx="2.5" ry="4" fill="#F08070" opacity=".7"/>` },
    tomato: { label: 'Tomato', svg: `<circle cx="24" cy="28" r="15" fill="#E0412B"/><ellipse cx="18" cy="24" rx="3" ry="4" fill="#F27A66" opacity=".8"/><path d="M24 15l-7 -2 4 4-6 3 7 0 2 4 2-4 7 0-6-3 4-4z" fill="${G}"/><path d="M24 15v-5" stroke="${G}" stroke-width="2.5" stroke-linecap="round"/>` },
    onion: { label: 'Onion', svg: `<path d="M24 8c2 6 16 12 16 23 0 7-7 12-16 12S8 38 8 31c0-11 14-17 16-23z" fill="#A9466E"/><path d="M24 11c-3 8-8 13-8 21M24 11c3 8 8 13 8 21M24 11v31" stroke="#7E2F50" stroke-width="1.5" fill="none"/><path d="M20 43h8" stroke="#E8D7B0" stroke-width="3" stroke-linecap="round"/>` },
    potato: { label: 'Potato', svg: `<path d="M9 26c0-9 8-14 17-13 9 1 14 6 13 14-1 9-9 13-17 13S9 34 9 26z" fill="#C2925B"/><g fill="#8E6438"><circle cx="18" cy="22" r="1.4"/><circle cx="29" cy="20" r="1.2"/><circle cx="31" cy="31" r="1.4"/><circle cx="20" cy="33" r="1.2"/><circle cx="25" cy="27" r="1"/></g>` },
    cabbage: { label: 'Cabbage', svg: `<circle cx="24" cy="26" r="16" fill="#8BC34A"/><path d="M24 10c-6 6-6 26 0 32M24 10c6 6 6 26 0 32M9 22c8 4 22 4 30 0" stroke="#5E9A2E" stroke-width="1.8" fill="none"/><circle cx="24" cy="26" r="7" fill="#B5DB72"/>` },
    carrot: { label: 'Carrot', svg: `<path d="M30 16l4 4L14 42c-3 2-6-1-4-4z" fill="#F07D1E"/><path d="M19 30l3 3M23 25l3 3M16 35l2 2" stroke="#C75F0E" stroke-width="1.6" stroke-linecap="round"/><path d="M32 18c0-6 2-10 6-12M32 18c3-3 8-4 11-2M32 18c-1-5-3-9-7-10" stroke="${G}" stroke-width="3" fill="none" stroke-linecap="round"/>` },
    leafy: { label: 'Leafy greens', svg: `<path d="M24 43V20" stroke="${G}" stroke-width="3" stroke-linecap="round"/><path d="M24 30C11 32 6 20 10 8c10 2 16 10 14 22z" fill="#4F9A35"/><path d="M24 26c11 2 17-8 14-19-9 1-15 8-14 19z" fill="#6BB33E"/><path d="M24 30C17 25 13 18 11 11M24 26c5-5 9-11 11-16" stroke="#2E6B22" stroke-width="1.5" fill="none"/>` },
    kale: { label: 'Kale / sukuma', svg: `<path d="M24 44V22" stroke="#2E6B22" stroke-width="3" stroke-linecap="round"/><path d="M24 34c-6 0-12-3-14-9 2-1 3-3 2-5 2-1 3-3 2-6 3 0 5-2 6-4 3 1 5 0 6-2 2 3 4 4 6 3 1 3 3 4 6 4-1 3 0 5 2 6-1 2 0 4 2 5-2 6-8 8-14 8z" fill="#2F6B3B"/><path d="M24 34V12M24 24l-7-5M24 28l8-6" stroke="#8FBF7A" stroke-width="1.5" fill="none"/>` },
    lettuce: { label: 'Lettuce', svg: `<path d="M24 42c-10 0-17-6-17-14 0-3 2-5 4-6-1-4 2-8 6-8 1-3 4-5 7-5s6 2 7 5c4 0 7 4 6 8 2 1 4 3 4 6 0 8-7 14-17 14z" fill="#A5D55A"/><path d="M24 42c-6-6-7-16-4-25M24 42c6-6 7-16 4-25" stroke="#6FA63A" stroke-width="1.6" fill="none"/>` },
    pepper: { label: 'Green pepper', svg: `<path d="M24 15c-3-2-13-2-14 9-1 9 3 18 8 18 2 0 4-2 6-2s4 2 6 2c5 0 9-9 8-18-1-11-11-11-14-9z" fill="#3F9A2A"/><path d="M24 15c-1 8-1 18 0 25" stroke="#2C7420" stroke-width="1.6" fill="none"/><path d="M24 15c0-4 2-7 5-8" stroke="${G}" stroke-width="3.5" fill="none" stroke-linecap="round"/>` },
    butternut: { label: 'Butternut / pumpkin', svg: `<path d="M24 9c5 0 6 5 6 10 0 4 7 6 7 14 0 6-6 10-13 10s-13-4-13-10c0-8 7-10 7-14 0-5 1-10 6-10z" fill="#E9B872"/><circle cx="24" cy="34" r="5" fill="#D9984A"/><path d="M24 9V5" stroke="${BR}" stroke-width="3" stroke-linecap="round"/>` },
    cucumber: { label: 'Cucumber', svg: `<rect x="5" y="18" width="38" height="13" rx="6.5" transform="rotate(-30 24 24)" fill="#3F8A3A"/><g fill="#A5D55A"><circle cx="16" cy="30" r="1.2"/><circle cx="22" cy="26" r="1.2"/><circle cx="28" cy="22" r="1.2"/><circle cx="33" cy="19" r="1.2"/><circle cx="19" cy="24" r="1"/><circle cx="29" cy="27" r="1"/></g>` },
    beans: { label: 'Beans / peas', svg: `<path d="M10 38C8 26 18 12 34 8c3-1 5 2 3 4C24 18 18 28 16 38c-1 3-5 3-6 0z" fill="#5FA83A"/><path d="M20 40c0-10 8-20 20-24 2-1 4 2 2 4-10 5-15 12-17 21-1 3-5 2-5-1z" fill="#7CC04B"/><g fill="#A8D97A"><circle cx="16" cy="28" r="2"/><circle cx="21" cy="21" r="2"/><circle cx="27" cy="15" r="2"/></g>` },
    fruit: { label: 'Other fruit', svg: `<circle cx="24" cy="27" r="15" fill="#D99A1E"/>${leaf(25, 12, -20)}<path d="M24 13v-4" stroke="${BR}" stroke-width="2.5" stroke-linecap="round"/>` },
    veg: { label: 'Other vegetable', svg: `<path d="M24 43V18" stroke="${G}" stroke-width="3" stroke-linecap="round"/><path d="M24 30C12 30 8 20 11 9c9 2 14 10 13 21zM24 24c10 0 15-8 13-18-8 1-13 8-13 18z" fill="${G2}"/>` },
  };
  const MATCH = [
    [/plantain|matooke|gonja|bogoya/, 'plantain'], [/banana/, 'banana'], [/mango/, 'mango'], [/avocado/, 'avocado'],
    [/orange|tangerine|mandarin/, 'orange'], [/pineapple/, 'pineapple'], [/melon/, 'watermelon'], [/paw ?paw|papaya/, 'papaya'],
    [/passion/, 'passion'], [/lemon|lime/, 'lemon'], [/apple/, 'apple'], [/tomato/, 'tomato'], [/onion|garlic/, 'onion'],
    [/potato|cassava|yam/, 'potato'], [/cabbage/, 'cabbage'], [/carrot/, 'carrot'], [/kale|sukuma/, 'kale'],
    [/lettuce/, 'lettuce'], [/spinach|dodo|amaranth|greens/, 'leafy'], [/pepper|capsicum|chilli/, 'pepper'],
    [/butternut|pumpkin|squash/, 'butternut'], [/cucumber|courgette|zucchini/, 'cucumber'], [/bean|pea\b|peas/, 'beans'],
  ];
  function keyFor(p) {
    if (!p) return '';
    if (p.icon && ICONS[p.icon]) return p.icon;
    const n = String(p.name || p).toLowerCase();
    for (const [rx, k] of MATCH) if (rx.test(n)) return k;
    return p.kind === 'Vegetable' ? 'veg' : 'fruit';
  }
  const svg = (key, size) => `<svg viewBox="0 0 48 48" width="${size || 32}" height="${size || 32}" aria-hidden="true" focusable="false">${(ICONS[key] || ICONS.fruit).svg}</svg>`;
  return { ICONS, keyFor, svg, keys: Object.keys(ICONS) };
});
