import {
  Megaphone, Palette, Scale, Briefcase, FileText, Camera, Truck, Car, Wrench, Hammer, Printer, Package,
  Users, HeartHandshake, GraduationCap, Stethoscope, BookOpen, Building2, ShoppingCart, CalendarDays,
  ClipboardList, Landmark, Shield, Utensils,
} from "lucide-react";

// Ícones que o gestor pode escolher para o módulo. O banco guarda só o nome (Sector.settings.icon);
// nome desconhecido cai no padrão.
export const SECTOR_ICONS = {
  Megaphone, Palette, Scale, Briefcase, FileText, Camera, Truck, Car, Wrench, Hammer, Printer, Package,
  Users, HeartHandshake, GraduationCap, Stethoscope, BookOpen, Building2, ShoppingCart, CalendarDays,
  ClipboardList, Landmark, Shield, Utensils,
};

export const sectorIcon = (name) => SECTOR_ICONS[name] ?? Megaphone;

export const SECTOR_COLORS = ["#3b82f6", "#8b5cf6", "#0ea5e9", "#14b8a6", "#16a34a", "#f59e0b", "#f97316", "#dc2626", "#ec4899", "#6b7280"];
