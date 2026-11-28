/**
 * A generated sign-in password shown once, on a slip or a screen: eight characters as one
 * word, without a gap (owner, 28 November 2026, "shorter passwords": the gap between two
 * groups of five confused people, who typed it as a space). Selecting and copying it gives
 * the password as it is typed.
 */
export function GeneratedPassword({ password }: { password: string }) {
  return <span data-generated-password="">{password}</span>;
}
