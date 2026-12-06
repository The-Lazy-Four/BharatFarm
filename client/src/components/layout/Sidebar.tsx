import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUpRight, ChevronDown, ChevronRight, LayoutGrid, Sprout, CloudSun, CalendarCheck, Map as MapIcon, ShieldCheck, TrendingUp, Users, Truck, ScanLine, CalendarDays, FileText, Calculator, HandHeart, Landmark, Package, MessageSquareText, type LucideIcon } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.js';
import { useLanguage } from '../../context/LanguageContext.js';

const ICON_MAP: Record<string, LucideIcon> = {
  grid_view: LayoutGrid,
  yard: Sprout,
  partly_cloudy_day: CloudSun,
  event_available: CalendarCheck,
  map: MapIcon,
  shield: ShieldCheck,
  monitoring: TrendingUp,
  groups: Users,
  local_shipping: Truck,
  center_focus_strong: ScanLine,
  calendar_month: CalendarDays,
  description: FileText,
  calculate: Calculator,
  volunteer_activism: HandHeart,
  account_balance: Landmark,
  inventory_2: Package,
  forum: MessageSquareText,
};

const destinations = [
  [
    { path: '/home', icon: 'grid_view', exact: true }, { path: '/basic-needs', icon: 'yard', exact: true }, { path: '/sih/climate-risk', icon: 'partly_cloudy_day' }, { path: '/sih/price-risk', icon: 'event_available' }, { path: '/sih/field-mapping', icon: 'map' }, { path: '/sih/crop-insurance', icon: 'shield' },
  ],
  [
    { path: '/sih/smart-mandi', icon: 'monitoring' }, { path: '/sih/smart-mandi?tab=sell', icon: 'groups' }, { path: '/farmer-pooling/pools', icon: 'local_shipping' },
  ],
  [
    { path: '/scanner', icon: 'center_focus_strong' }, { path: '/crop-roadmap', icon: 'calendar_month' }, { path: '/records', icon: 'description' }, { path: '/calculator', icon: 'calculate' }, { path: '/schemes', icon: 'volunteer_activism' }, { path: '/loan-eligibility', icon: 'account_balance' }, { path: '/orders', icon: 'inventory_2' }, { path: '/sih/sahayak', icon: 'forum' },
  ],
];
const names = {
  en: [['Your farm', 'Overview', 'Basic Farmer Needs', 'Climate & weather', 'Before You Sow', 'My fields', 'Crop insurance'], ['Markets & movement', 'Live Mandi', 'Group Selling', 'Group Transport'], ['Everyday tools', 'Crop health scan', 'Crop calendar', 'Farm records', 'Cost calculator', 'Schemes & support', 'Credit & loans', 'Orders', 'Ask Sahayak']],
  hi: [['आपका खेत', 'मुख्य पृष्ठ', 'बुनियादी किसान सेवाएँ', 'मौसम और जलवायु', 'बुवाई से पहले', 'मेरे खेत', 'फसल बीमा'], ['बाज़ार और ढुलाई', 'मंडी भाव', 'सामूहिक बिक्री', 'बाज़ार', 'सामूहिक खरीद', 'सामूहिक परिवहन'], ['रोज़मर्रा के औज़ार', 'फसल स्वास्थ्य जाँच', 'फसल कैलेंडर', 'खेत के रिकॉर्ड', 'लागत कैलकुलेटर', 'योजनाएँ और सहायता', 'ऋण और कर्ज़', 'ऑर्डर', 'सहायक से पूछें']],
  bn: [['আপনার খামার', 'মূল পাতা', 'মৌলিক কৃষক পরিষেবা', 'আবহাওয়া ও জলবায়ু', 'বপনের আগে', 'আমার ক্ষেত', 'ফসল বিমা'], ['বাজার ও পরিবহন', 'মাণ্ডি দর', 'সমবায়ে বিক্রি', 'বাজার', 'সমবায়ে কেনা', 'সমবায় পরিবহন'], ['দৈনন্দিন সরঞ্জাম', 'ফসলের স্বাস্থ্য পরীক্ষা', 'ফসল ক্যালেন্ডার', 'খামারের নথি', 'খরচের হিসাব', 'প্রকল্প ও সহায়তা', 'ঋণ ও ক্রেডিট', 'অর্ডার', 'সহায়ককে জিজ্ঞাসা']],
} as const;

export const Sidebar: React.FC = () => {
  const { user, getUserInitials } = useAuth();
  const { language } = useLanguage();
  const location = useLocation();
  const currentNames = names[language];
  const activeSection = Math.max(0, destinations.findIndex(items => items.some(item => location.pathname === item.path.split('?')[0])));
  const [expandedSection, setExpandedSection] = useState(activeSection);
  useEffect(() => setExpandedSection(activeSection), [activeSection]);
  const isItemActive = (path: string, exact = false) => {
    const [pathname, query] = path.split('?');
    if (location.pathname !== pathname) return false;
    if (query) return location.search.slice(1) === query;
    return exact ? location.search.length === 0 : true;
  };
  return <aside className="bf-sidebar" aria-label={currentNames[0][0]}>
    <div className="bf-sidebar-intro"><span className="bf-sidebar-eyebrow">{language === 'hi' ? 'किसान कार्यक्षेत्र' : language === 'bn' ? 'কৃষক কর্মক্ষেত্র' : 'FARMER WORKSPACE'}</span><div className="bf-sidebar-season">{language === 'hi' ? 'आपका अगला कदम यहीं से।' : language === 'bn' ? 'আপনার পরের পদক্ষেপ এখানেই।' : 'Your next move starts here.'}</div>{user?.district && <div className="bf-sidebar-location">{user.district}{user.state ? ` · ${user.state}` : ''}</div>}</div>
    <nav className="bf-sidebar-nav" aria-label={currentNames[0][0]}>{destinations.map((items, sectionIndex) => <section className={`bf-nav-section${expandedSection === sectionIndex ? ' is-expanded' : ' is-collapsed'}`} key={sectionIndex}><h2><button type="button" className="bf-nav-section-toggle" aria-expanded={expandedSection === sectionIndex} onClick={() => setExpandedSection(expandedSection === sectionIndex ? -1 : sectionIndex)}>{currentNames[sectionIndex][0]}<ChevronDown size={13} aria-hidden="true"/></button></h2>{expandedSection === sectionIndex && items.map((item, itemIndex) => {
      const active = isItemActive(item.path, item.exact);
      const [to, query] = item.path.split('?');
      return <Link key={item.path} to={query ? { pathname: to, search: `?${query}` } : to} className={`bf-nav-item${active ? ' is-active' : ''}`} aria-current={active ? 'page' : undefined}>{(() => { const Icon = ICON_MAP[item.icon] || LayoutGrid; return <Icon size={17} strokeWidth={1.9} aria-hidden="true" style={{ flexShrink: 0 }} />; })()}<span>{currentNames[sectionIndex][itemIndex + 1]}</span>{active && <ChevronRight className="bf-nav-current" size={14} aria-hidden="true"/>}</Link>;
    })}</section>)}</nav>
    <Link className="bf-sidebar-profile" to="/profile"><span className="bf-sidebar-avatar">{getUserInitials()}</span><span className="bf-sidebar-profile-copy"><strong>{user?.fullName || (language === 'hi' ? 'अपनी प्रोफ़ाइल पूरी करें' : language === 'bn' ? 'প্রোফাইল সম্পূর্ণ করুন' : 'Complete your profile')}</strong><small>{language === 'hi' ? 'प्रोफ़ाइल और सेटिंग' : language === 'bn' ? 'প্রোফাইল ও সেটিংস' : 'Profile & settings'}</small></span><ArrowUpRight size={15} aria-hidden="true"/></Link>
  </aside>;
};
