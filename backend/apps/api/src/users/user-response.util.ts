type UserWithPasswordHash = {
  passwordHash: string;
};

export function stripPasswordHash<T extends UserWithPasswordHash>(user: T) {
  const { passwordHash, ...safeUser } = user;
  void passwordHash;
  return safeUser;
}
