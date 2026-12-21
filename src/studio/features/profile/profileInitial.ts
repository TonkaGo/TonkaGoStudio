import type { User } from "../../../api/types";

export function profileInitial(user: Pick<User, "display_name" | "username">): string {
  return (user.display_name.trim().charAt(0) || user.username.charAt(0)).toUpperCase();
}
