// 工作分期只约束已有明确年代证据的对象；其余体量仍须逐项考证。
export const WORKING_PHASE = Object.freeze({ id: 'qianlong-1790', year: 1790, label: '乾隆晚期（约1790）' });
export function phaseFor(engine) {
  const all = engine.params?.get('period') === 'all-recorded';
  return all ? { id: 'all-recorded', year: null, label: '全部登记对象（非历史同期）' } : WORKING_PHASE;
}
export function includeDated(engine, key, from, source) {
  const phase = phaseFor(engine);
  const included = phase.year === null || phase.year >= from;
  const registry = engine.registry.phase ||= { ...phase, decisions: [], limitation: '未登记年代的对象不等于已验证属于本期' };
  registry.decisions.push({ key, from, source, included });
  return included;
}
