// UserAvatar: the profile picture of a user, or the initial without one.
import { apiUrl } from "../../api/client";
import type { User } from "../../api/types";

type AvatarUser = Pick<User, "id" | "username" | "display_name" | "avatar">;

export function profileInitial(user: Pick<User, "display_name" | "username">): string {
  return (user.display_name.trim().charAt(0) || user.username.charAt(0)).toUpperCase();
}

/** The hash in the address changes with every new picture. */
export function avatarUrl(user: Pick<User, "id" | "avatar">): string | null {
  return user.avatar ? apiUrl(`/users/${user.id}/avatar?v=${encodeURIComponent(user.avatar)}`) : null;
}

/** Fills its parent circle; className adds a circle of its own. */
export function UserAvatar({ user, className }: { user: AvatarUser; className?: string }) {
  const url = avatarUrl(user);
  const content = url ? <img className="user-avatar-image" src={url} alt="" draggable={false} /> : profileInitial(user);
  return className ? <span className={className} aria-hidden="true">{content}</span> : content;
}
