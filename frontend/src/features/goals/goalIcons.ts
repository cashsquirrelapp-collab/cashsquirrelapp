import {
  Baby, Camera, Car, Gem, Gift, GraduationCap, Guitar, Heart, Home, Laptop, LifeBuoy, PiggyBank,
  Plane, ShoppingBag, Smartphone, Tent, TrendingUp, Wallet, type LucideIcon,
} from 'lucide-react';
import type { Goal } from '../../../../shared/types';

import { T } from '../../i18n/tr';
// Goal pictures are line icons (or the user's own photo) -- no emoji. Goals saved before icons
// existed only have an emoji, so known emoji map to the matching icon and anything else falls
// back to an icon for the goal's type. Nothing in the stored data needs to change.

export const GOAL_ICONS: { key: string; label: string; Icon: LucideIcon }[] = [
  { key: 'piggy', label: T("เงินออม"), Icon: PiggyBank },
  { key: 'wallet', label: T("กระเป๋าเงิน"), Icon: Wallet },
  { key: 'invest', label: T("ลงทุน"), Icon: TrendingUp },
  { key: 'emergency', label: T("เงินสำรอง"), Icon: LifeBuoy },
  { key: 'home', label: T("บ้าน"), Icon: Home },
  { key: 'car', label: T("รถ"), Icon: Car },
  { key: 'travel', label: T("ท่องเที่ยว"), Icon: Plane },
  { key: 'camp', label: T("แคมป์"), Icon: Tent },
  { key: 'laptop', label: T("คอมพิวเตอร์"), Icon: Laptop },
  { key: 'phone', label: T("มือถือ"), Icon: Smartphone },
  { key: 'camera', label: T("กล้อง"), Icon: Camera },
  { key: 'study', label: T("การศึกษา"), Icon: GraduationCap },
  { key: 'music', label: T("ดนตรี"), Icon: Guitar },
  { key: 'shopping', label: T("ซื้อของ"), Icon: ShoppingBag },
  { key: 'gift', label: T("ของขวัญ"), Icon: Gift },
  { key: 'wedding', label: T("แต่งงาน"), Icon: Gem },
  { key: 'family', label: T("ครอบครัว"), Icon: Baby },
  { key: 'health', label: T("สุขภาพ"), Icon: Heart },
];

const BY_KEY = new Map(GOAL_ICONS.map(i => [i.key, i]));
// The bullseye left on 2026-12-07 (owner: "ไม่ค่อยชอบไอคอน"): goals saved with it (the old default) show the piggy bank.
BY_KEY.set('target', { key: 'piggy', label: T("เงินออม"), Icon: PiggyBank });

const FROM_EMOJI: Record<string, string> = {
  '🎯': 'target', '🐷': 'piggy', '💰': 'wallet', '📈': 'invest', '🚨': 'emergency', '🛟': 'emergency',
  '🏠': 'home', '🚗': 'car', '✈️': 'travel', '🏕️': 'camp', '💻': 'laptop', '📱': 'phone', '📷': 'camera',
  '🎓': 'study', '🎸': 'music', '🛍️': 'shopping', '🎁': 'gift', '💍': 'wedding', '👶': 'family', '❤️': 'health',
};

const FROM_TYPE: Record<Goal['type'], string> = { save: 'piggy', invest: 'invest', emergency: 'emergency', buy: 'shopping' };

/** The icon key to show for a goal: its own choice, else its old emoji's match, else its type's. */
export function goalIconKey(goal: Pick<Goal, 'type'> & { icon?: string; emoji?: string }): string {
  if (goal.icon === 'target') return 'piggy';
  if (goal.icon && BY_KEY.has(goal.icon)) return goal.icon;
  const fromEmoji = goal.emoji ? FROM_EMOJI[goal.emoji.trim()] : undefined;
  const key = fromEmoji || FROM_TYPE[goal.type] || 'piggy';
  return key === 'target' ? 'piggy' : key;
}

export const goalIcon = (key: string): LucideIcon => BY_KEY.get(key)?.Icon ?? PiggyBank;
