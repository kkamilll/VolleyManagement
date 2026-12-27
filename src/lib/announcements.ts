import type { Announcement, AppDatabase, User } from './types';

type AnnouncementInput = Pick<Announcement, 'title' | 'content' | 'priority' | 'category'> &
  Partial<Pick<Announcement, 'isPinned' | 'link'>>;

/** Dodaje komunikat na początek listy; autor ma go od razu oznaczony jako przeczytany. */
export function publishAnnouncement(
  db: AppDatabase,
  author: Pick<User, 'id' | 'name' | 'role'>,
  idPrefix: string,
  input: AnnouncementInput
): Announcement {
  const now = new Date().toISOString();
  const announcement: Announcement = {
    ...input,
    id: `${idPrefix}_${Date.now()}`,
    createdById: author.id,
    createdByName: author.name,
    createdByRole: author.role,
    createdAt: now,
    readBy: [{ userId: author.id, userName: author.name, readAt: now }],
  };
  db.announcements = [announcement, ...(db.announcements || [])];
  return announcement;
}
