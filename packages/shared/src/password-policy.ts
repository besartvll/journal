// Keep this policy aligned with class-validator's IsStrongPassword validator.
export const PASSWORD_POLICY = {
  minLength: 12,
  minNumbers: 1,
  minLowercase: 1,
  minUppercase: 1,
  minSymbols: 1,
} as const;
export const PASSWORD_POLICY_MESSAGE =
  "Password must have at least 12 characters, including uppercase, lowercase, a number and a symbol.";
const SYMBOLS = "-#!$@£%^&*()_+|~=`{}[]:\";'<>?,./\\ ";
export function satisfiesPasswordPolicy(password: string) {
  return (
    password.length >= PASSWORD_POLICY.minLength &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /[0-9]/.test(password) &&
    Array.from(password).some((char) => SYMBOLS.includes(char))
  );
}
