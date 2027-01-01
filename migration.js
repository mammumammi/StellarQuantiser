// Only the two known setters can appear in executable output.
export function propose(source, goals, previous = []) {
  const roles = new Set(previous);
  for (const goal of goals) {
    const body = source.split('pub fn ' + goal + '(')[1]?.split('pub fn')[0];
    const role = body?.match(
      /Self::(admin|upgrader)\(env\.clone\(\)\)\.require_auth\(\);/,
    )?.[1];
    if (!role || !source.includes('pub fn set_' + role + '('))
      throw Error('Manual review required for ' + goal);
    roles.add(role);
  }
  return [...roles];
}

export function handoff(roles, account) {
  return roles.map((role) => ({ method: 'set_' + role, target: account }));
}
