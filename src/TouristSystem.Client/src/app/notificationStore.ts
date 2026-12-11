import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type NotificationRole = 'Admin' | 'Owner' | 'Tourist';
export type NotificationType = 'registration' | 'booking' | 'system' | 'moderation';
export type NotificationParams = Record<string, string | number>;

/**
 * A notification stores translation KEYS and parameters, not finished sentences,
 * so it is always shown in the language the user selects now (not the one active when it was created).
 */
export interface INotification {
  id: string;
  titleKey: string;
  messageKey: string;
  params?: NotificationParams;
  /** Unix time in ms; shown as "5 minutes ago" in the current language. */
  createdAt: number;
  isRead: boolean;
  role: NotificationRole;
  type: NotificationType;
}

interface NotificationState {
  notifications: INotification[];
  addNotification: (
    titleKey: string,
    messageKey: string,
    role: NotificationRole,
    type: NotificationType,
    params?: NotificationParams
  ) => void;
  markAsRead: (id: string) => void;
  markAllAsRead: (userRole: string) => void;
  clearAll: (userRole: string) => void;
}

const MINUTE = 60_000;

/** Demo notifications shown until real ones arrive from the server. */
function seedNotifications(now: number = Date.now()): INotification[] {
  const seed = (id: string, ageMinutes: number, role: NotificationRole, type: NotificationType, params?: NotificationParams): INotification => ({
    id,
    titleKey: `notifications.seed.${id}.title`,
    messageKey: `notifications.seed.${id}.message`,
    params,
    createdAt: now - ageMinutes * MINUTE,
    isRead: false,
    role,
    type,
  });
  return [
    seed('adm1', 5, 'Admin', 'registration', { name: 'John Doe' }),
    seed('adm2', 60, 'Admin', 'moderation', { place: 'Hisor Fortress' }),
    seed('adm3', 120, 'Admin', 'system'),
    seed('own1', 12, 'Owner', 'booking', { name: 'Muhammadsoleh Nusratzoda', hotel: 'Serena Hotel', room: '102' }),
    seed('own2', 180, 'Owner', 'booking', { name: 'Pamir Transit Services', restaurant: 'Toqi Restaurant', guests: 4 }),
    seed('tou1', 8, 'Tourist', 'booking', { hotel: 'Serena Hotel' }),
    seed('tou2', 240, 'Tourist', 'system', { restaurant: 'Toqi Restaurant' }),
  ];
}

export const useNotificationStore = create<NotificationState>()(
  persist(
    (set) => ({
      notifications: seedNotifications(),

      addNotification: (titleKey, messageKey, role, type, params) => set((state) => {
        const newNotif: INotification = {
          id: `${type}_${Date.now()}`,
          titleKey,
          messageKey,
          params,
          createdAt: Date.now(),
          isRead: false,
          role,
          type
        };
        return {
          notifications: [newNotif, ...state.notifications]
        };
      }),

      markAsRead: (id) => set((state) => ({
        notifications: state.notifications.map((n) =>
          n.id === id ? { ...n, isRead: true } : n
        )
      })),

      markAllAsRead: (userRole) => set((state) => {
        const targetGroup = getTargetGroup(userRole);
        return {
          notifications: state.notifications.map((n) =>
            n.role === targetGroup ? { ...n, isRead: true } : n
          )
        };
      }),

      clearAll: (userRole) => set((state) => {
        const targetGroup = getTargetGroup(userRole);
        return {
          notifications: state.notifications.filter((n) => n.role !== targetGroup)
        };
      })
    }),
    {
      name: 'tourist-notification-storage',
      // v1: notifications store translation keys instead of English sentences.
      // Older saved notifications (fixed English text) are replaced by the demo set.
      version: 1,
      migrate: (persisted, version) => {
        if (version < 1) return { notifications: seedNotifications() } as unknown as NotificationState;
        return persisted as NotificationState;
      }
    }
  )
);

// Helper to categorize roles into Admin, Owner, and Tourist groups
export function getTargetGroup(role: string): 'Admin' | 'Owner' | 'Tourist' {
  if (role === 'Admin' || role === 'SuperAdmin') return 'Admin';
  if (role === 'HotelOwner' || role === 'RestaurantOwner' || role === 'TransportOwner' || role === 'Guide') return 'Owner';
  return 'Tourist';
}
