export const roleLabels = {
  admin: '管理员',
  manager: '项目负责人',
  employee: '员工',
};

export function canManageProjects(role) {
  return role === 'admin' || role === 'manager';
}

export function matchAssignee(people, name) {
  const key = name?.trim().normalize('NFKC').toLowerCase();
  if (!key) return '';
  const matches = people.filter((person) => person.name.normalize('NFKC').toLowerCase() === key || person.username === key);
  return matches.length === 1 ? matches[0].id : '';
}
