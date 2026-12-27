// Les liaisons viennent des id/toPortal reels, jamais des centres de cartes.
export function pairStarMapPortals(nodes, maps) {
  const ids = new Map(nodes.map(n => [n.id.toLowerCase(), n.id])), pairs = [], seen = new Set();
  for (const node of nodes) {
    const source = maps.get(node.id);
    if (!source) continue;
    for (const portal of source.portals || []) {
      if (portal.hidden || portal.factionReturn || portal.arrival) continue;
      const targetId = ids.get(String(portal.toMap || '').toLowerCase()), target = maps.get(targetId);
      if (!target) continue;
      const destination = portal.toPortal
        ? target.portals.find(p => p.id === portal.toPortal)
        : target.portals.find(p => p.arrival) || target.portals.find(p => String(p.toMap).toLowerCase() === node.id.toLowerCase());
      if (!destination) continue;
      const key = [node.id + ':' + portal.id, targetId + ':' + destination.id].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      const conditional = destination.factionReturn === true;
      const reciprocal = !destination.hidden && (conditional || (String(destination.toMap).toLowerCase() === node.id.toLowerCase()
        && (!destination.toPortal || destination.toPortal === portal.id)));
      pairs.push({ key, a: node.id, b: targetId, source: portal, destination,
        oneWay: !reciprocal, conditional, cost: Math.max(Number(portal.shortcutCreditCost) || 0, Number(destination.shortcutCreditCost) || 0) });
    }
  }
  return pairs;
}

// Itineraire physique : sens uniques, portail impose au dernier saut et
// retour LOW selon la firme. Preferer un trajet gratuit avant les raccourcis.
export function findStarMapItinerary(routes, from, to, { sector = '1', via = null } = {}) {
  const ids = new Map(routes.flatMap(r => [r.a, r.b]).map(id => [id.toLowerCase(), id]));
  from = ids.get(String(from).toLowerCase()); to = ids.get(String(to).toLowerCase());
  if (!from || !to) return null;
  const edges = [];
  const add = (r, reverse) => {
    const source = reverse ? r.destination : r.source, destination = reverse ? r.source : r.destination;
    const a = reverse ? r.b : r.a, b = reverse ? r.a : r.b;
    if (source.hidden || source.arrival || (source.factionReturn && b.toLowerCase() !== `${sector}-${Math.max(1, Math.floor(Number(source.factionLevel) || 3))}`)) return;
    edges.push({ key: r.key, from: a, to: b, portalId: source.id, arrivalPortalId: destination.id,
      cost: Math.max(0, Number(source.shortcutCreditCost) || 0), conditional: r.conditional });
  };
  for (const r of routes) { add(r, false); if (!r.oneWay) add(r, true); }
  const last = via ? edges.find(e => e.from.toLowerCase() === String(via.from).toLowerCase()
    && e.portalId === via.portalId && e.to === to) : null;
  if (via && !last) return null;
  const goal = last ? last.from : to;
  const pending = [{ map: from, steps: [], cost: 0 }], best = new Map([[from, [0, 0]]]);
  while (pending.length) {
    pending.sort((a, b) => a.cost - b.cost || a.steps.length - b.steps.length);
    const current = pending.shift(), score = best.get(current.map);
    if (current.cost !== score[0] || current.steps.length !== score[1]) continue;
    if (current.map === goal) {
      const steps = last ? [...current.steps, last] : current.steps;
      return { maps: [from, ...steps.map(e => e.to)], steps,
        totalCost: current.cost + (last?.cost || 0) };
    }
    for (const edge of edges) {
      if (edge.from !== current.map) continue;
      const cost = current.cost + edge.cost, hops = current.steps.length + 1, previous = best.get(edge.to);
      if (previous && (previous[0] < cost || (previous[0] === cost && previous[1] <= hops))) continue;
      best.set(edge.to, [cost, hops]);
      pending.push({ map: edge.to, steps: [...current.steps, edge], cost });
    }
  }
  return null;
}

