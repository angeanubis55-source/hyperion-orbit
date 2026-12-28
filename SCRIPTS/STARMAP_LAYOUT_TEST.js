import test from 'node:test';
import assert from 'node:assert/strict';
import { STARMAP_NODES as nodes, STARMAP_BOARD as board, STARMAP_TILE as tile } from '../SRC/DATA/STARMAP.js';
import { pairStarMapPortals, findStarMapItinerary } from '../SRC/CORE/STARMAP_LAYOUT.js';

const maps = new Map(await Promise.all(nodes.map(async n => {
  const world = await import(`../MAPS/${n.folder}/WORLD.js`);
  const portals = (await import(`../MAPS/${n.folder}/SPAWNS.js`)).getZonePortals(world.WORLD);
  return [n.id, { ...world.WORLD, portals }];
})));
const layout = { routes: pairStarMapPortals(nodes, maps) };
const sizeOf = n => n.big ? tile.big : tile.small;
const centerOf = n => ({ x: n.x + sizeOf(n).w / 2, y: n.y + sizeOf(n).h / 2 });

test('les tuiles hexagonales restent dans la planche sans se chevaucher', () => {
  for (const n of nodes) {
    const size = sizeOf(n);
    assert.ok(n.x >= 0 && n.y >= 0 && n.x + size.w <= board.w && n.y + size.h <= board.h, n.id);
  }
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const a = nodes[i], b = nodes[j], ca = centerOf(a), cb = centerOf(b);
    // Rayon inscrit d'un hexagone = demi-hauteur ; les bordures officielles se recouvrent de quelques px.
    const min = sizeOf(a).h / 2 + sizeOf(b).h / 2 - 6;
    assert.ok(Math.hypot(ca.x - cb.x, ca.y - cb.y) >= min, `${a.id}/${b.id}`);
  }
});

test('la carte ??? est visible, sans saut ni liaison', () => {
  const cursed = nodes.find(n => n.id === 'MAUDITE');
  assert.ok(cursed && cursed.big && cursed.label === '???' && cursed.jumpable === false);
  assert.ok(!layout.routes.some(r => r.a === 'MAUDITE' || r.b === 'MAUDITE'));
});

test('les cartes annexes sont visibles sans autoriser Jump', () => {
  assert.equal(nodes.length, 38);
  for (const id of ['1-BL', '2-BL', '3-BL', 'X-BL', '5-2', 'low', 'qz', 'MAUDITE']) assert.equal(nodes.find(n => n.id === id)?.jumpable, false, id);
  assert.equal(nodes.filter(n => n.jumpable).length, 30);
});

test('chaque portail du jeu vers une carte visible possede sa vraie liaison', () => {
  assert.equal(layout.routes.length, 63);
  for (const node of nodes) for (const portal of maps.get(node.id).portals) {
    // ??? : aucune liaison affichée, à trouver soi-même.
    if (portal.hidden || portal.factionReturn || String(portal.toMap).toLowerCase() === 'maudite' || !nodes.some(n => n.id.toLowerCase() === String(portal.toMap).toLowerCase())) continue;
    const route = layout.routes.find(r => (r.a === node.id && r.source.id === portal.id) || (r.b === node.id && r.destination.id === portal.id));
    assert.ok(route, node.id + '/' + portal.id);
    if (portal.toPortal) assert.equal(route.a === node.id ? route.destination.id : route.source.id, portal.toPortal);
  }
});

test('LOW, QZ et le sens unique de 5-2 respectent les regles reelles', () => {
  const low = layout.routes.filter(r => r.b === 'low');
  assert.equal(low.length, 3);
  assert.ok(low.every(r => r.conditional && !r.oneWay && r.destination.id === 'p_low_return'));
  const qz = layout.routes.filter(r => r.b === 'qz');
  assert.equal(qz.length, 3); assert.ok(qz.every(r => r.conditional && !r.oneWay && r.destination.id === 'p_qz_return'));
  const pirate = layout.routes.find(r => r.a === '5-2' && r.b === '4-4');
  assert.ok(pirate.oneWay && pirate.destination.hidden);
  assert.equal(layout.routes.find(r => [r.a, r.b].includes('5-2') && [r.a, r.b].includes('4-5')).oneWay, false);
});

test('un identifiant de portail absent ne cree pas une fausse liaison', () => {
  const testNodes = [{ id: 'a' }, { id: 'b' }];
  const testMaps = new Map([['a', { portals: [{ id: 'out', toMap: 'b', toPortal: 'absent' }] }],
    ['b', { portals: [{ id: 'other', toMap: 'a', hidden: true }] }]]);
  assert.deepEqual(pairStarMapPortals(testNodes, testMaps), []);
});

test('le trajet part de la carte actuelle et se termine par le portail BL choisi', () => {
  const route = findStarMapItinerary(layout.routes, '1-1', '1-BL', { via: { from: '1-8', portalId: 'p_18_to_1BL' } });
  assert.ok(route.steps.length > 2);
  assert.equal(route.maps[0], '1-1');
  assert.equal(route.maps.at(-2), '1-8'); assert.equal(route.maps.at(-1), '1-BL');
  assert.equal(route.steps.at(-1).portalId, 'p_18_to_1BL');
  assert.equal(route.totalCost, 0);
  for (let i = 0; i < route.steps.length; i++) {
    const step = route.steps[i];
    assert.equal(step.from, route.maps[i]); assert.equal(step.to, route.maps[i + 1]);
    const portal = maps.get(step.from).portals.find(p => p.id === step.portalId);
    assert.ok(portal && !portal.hidden && !portal.arrival);
    assert.equal(portal.toMap.toLowerCase(), step.to.toLowerCase());
  }
});

test('QZ ne ressort que vers la X-7 de sa firme et les arrivees cachees restent a sens unique', () => {
  // Sortie QZ : portail QZ de la X-7 de sa firme.
  assert.deepEqual(findStarMapItinerary(layout.routes, 'qz', '2-7', { sector: '2' })?.maps, ['qz', '2-7']);
  assert.equal(findStarMapItinerary(layout.routes, 'qz', '1-7', { sector: '2' })?.maps[1], '2-7');
  const pirate = layout.routes.find(r => r.a === '5-2' && r.b === '4-4');
  assert.ok(findStarMapItinerary(layout.routes, '5-2', '4-4', { via: { from: '5-2', portalId: pirate.source.id } }));
  assert.equal(findStarMapItinerary(layout.routes, '4-4', '5-2', { via: { from: '4-4', portalId: pirate.destination.id } }), null);
});

test('le retour LOW du trajet est celui de la firme du joueur', () => {
  for (const sector of ['1', '2', '3']) {
    const route = findStarMapItinerary(layout.routes, 'low', `${sector}-3`, { sector });
    assert.equal(route.steps.length, 1); assert.equal(route.steps[0].portalId, 'p_low_return');
    assert.equal(route.steps[0].to, `${sector}-3`);
    const other = sector === '1' ? '2' : '1';
    assert.equal(findStarMapItinerary(layout.routes, 'low', `${other}-3`,
      { sector, via: { from: 'low', portalId: 'p_low_return' } }), null);
  }
});

test('le trajet prefere les portails gratuits mais conserve un raccourci payant explicitement choisi', () => {
  const edge = (a, b, cost = 0) => ({ a, b, key: `${a}-${b}`, source: { id: a + b, shortcutCreditCost: cost },
    destination: { id: b + a, shortcutCreditCost: cost }, oneWay: false });
  const routes = [edge('a', 'c', 100), edge('a', 'b'), edge('b', 'c')];
  assert.deepEqual(findStarMapItinerary(routes, 'a', 'c').maps, ['a', 'b', 'c']);
  const paid = findStarMapItinerary(routes, 'a', 'c', { via: { from: 'a', portalId: 'ac' } });
  assert.deepEqual(paid.maps, ['a', 'c']); assert.equal(paid.totalCost, 100);
  assert.deepEqual(findStarMapItinerary(routes, 'a', 'a').steps, []);
  assert.equal(findStarMapItinerary(routes, 'a', 'c', { via: { from: 'a', portalId: 'absent' } }), null);
});

test("l'index bot exclut les portails cachés (aller simple 4-4 <- 5-2)", async () => {
  const { loadPortalIndex } = await import('../QUEST/QUEST_LOCATIONS.js');
  const index = await loadPortalIndex();
  assert.ok(!(index['4-4'] || []).includes('5-2'), 'pas de départ 4-4 -> 5-2');
  assert.ok((index['4-5'] || []).includes('5-2'), 'entrée 4-5 -> 5-2 conservée');
  assert.ok((index['5-2'] || []).includes('4-4'), 'retour 5-2 -> 4-4 conservé');
});
