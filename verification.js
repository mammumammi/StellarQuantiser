// Independent specification for the bundled vault, including role transfers.
export const policy = {
  withdraw: 'admin',
  set_admin: 'admin',
  upgrade: 'upgrader',
  set_upgrader: 'upgrader',
};

export function review(source, roles) {
  const methods = [...source.matchAll(/pub fn (\w+)\(/g)].map(
    (match) => match[1],
  );
  const known = ['__constructor', 'admin', 'upgrader', ...Object.keys(policy)];
  if (
    methods.some((name) => !known.includes(name)) ||
    methods.length !== known.length
  )
    throw Error('Unsupported vault interface');
  if (roles.some((role) => !['admin', 'upgrader'].includes(role)))
    throw Error('Unknown role');
  const missing = [];
  for (const [method, role] of Object.entries(policy)) {
    const body = source.split('pub fn ' + method + '(')[1]?.split('pub fn')[0];
    if (!body?.includes('Self::' + role + '(env.clone()).require_auth();'))
      throw Error('Unverified authorization for ' + method);
    if (!roles.includes(role)) missing.push(method);
  }
  return missing;
}
