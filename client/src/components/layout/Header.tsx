import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import { ArrowUpRight, Languages, Moon, Sun, UserRound, Sprout, Text } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.js';
import { useTheme } from '../../context/ThemeContext.js';
import { useDataSaver } from '../../context/DataSaverContext.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { useAccessibility } from '../../context/AccessibilityContext.js';

const links = ['/home', '/sih/smart-mandi', '/marketplace', '/farmer-pooling/pools'];
const labels = {
  en: { nav: ['Overview', 'Live Mandi', 'Marketplace', 'Transport'], brand: 'Farm tools, in one place', skip: 'Skip to content', text: 'Text size', data: 'Data saver', dark: 'Switch to dark theme', light: 'Switch to light theme', profile: 'Your profile', settings: 'Account settings' },
  hi: { nav: ['मुख्य पृष्ठ', 'मंडी भाव', 'बाज़ार', 'ढुलाई'], brand: 'खेती के सभी औज़ार, एक जगह', skip: 'मुख्य सामग्री पर जाएँ', text: 'अक्षर का आकार', data: 'डेटा सेवर', dark: 'डार्क थीम चालू करें', light: 'लाइट थीम चालू करें', profile: 'आपकी प्रोफ़ाइल', settings: 'खाता सेटिंग' },
  bn: { nav: ['মূল পাতা', 'মাণ্ডি দর', 'বাজার', 'পরিবহন'], brand: 'চাষের সব সরঞ্জাম, এক জায়গায়', skip: 'মূল বিষয়বস্তুতে যান', text: 'লেখার আকার', data: 'ডেটা সেভার', dark: 'ডার্ক থিম চালু করুন', light: 'লাইট থিম চালু করুন', profile: 'আপনার প্রোফাইল', settings: 'অ্যাকাউন্ট সেটিংস' },
} as const;

export const Header: React.FC = () => {
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { dataSaverMode, toggleDataSaverMode } = useDataSaver();
  const { language, setLanguage } = useLanguage();
  const { fontSize, increaseFontSize, decreaseFontSize, skipToContent } = useAccessibility();
  const copy = labels[language];
  return <header className="bf-topbar">
    <button className="bf-skip-link" type="button" onClick={skipToContent}>{copy.skip}</button>
    <Link className="bf-brand" to="/" aria-label="BharatFarm home"><span className="bf-brand-mark"><img src="/logo.png" alt="" /></span><span className="bf-brand-copy"><strong>Bharat<span>Farm</span></strong><small>{copy.brand}</small></span></Link>
    <nav className="bf-primary-nav" aria-label="Primary navigation">{links.map((to, i) => <NavLink key={to} to={to} end={i === 0} className={({ isActive }) => `bf-primary-link${isActive ? ' is-active' : ''}`}>{copy.nav[i]}</NavLink>)}</nav>
    <div className="bf-topbar-tools">
      <div className="bf-accessibility-tools" aria-label={copy.text}><button type="button" onClick={decreaseFontSize} aria-label="Decrease text size" disabled={fontSize === 'sm'}>A−</button><Text size={15} aria-hidden="true"/><button type="button" onClick={increaseFontSize} aria-label="Increase text size" disabled={fontSize === 'lg'}>A+</button></div>
      <label className="bf-language-control"><Languages size={16} aria-hidden="true"/><select value={language} onChange={e => setLanguage(e.target.value)} aria-label="Language"><option value="en">English</option><option value="hi">हिन्दी</option><option value="bn">বাংলা</option></select></label>
      <button className={`bf-icon-control${dataSaverMode ? ' is-on' : ''}`} type="button" onClick={toggleDataSaverMode} aria-label={`${copy.data}: ${dataSaverMode ? 'on' : 'off'}`} aria-pressed={dataSaverMode} title={`${copy.data}: ${dataSaverMode ? 'on' : 'off'}`}><Sprout size={18} aria-hidden="true"/></button>
      <button className="bf-icon-control" type="button" onClick={toggleTheme} aria-label={theme === 'light' ? copy.dark : copy.light} aria-pressed={theme === 'dark'} title={theme === 'light' ? copy.dark : copy.light}>{theme === 'light' ? <Moon size={18} aria-hidden="true"/> : <Sun size={18} aria-hidden="true"/>}</button>
      <Link className="bf-account-link" to="/profile"><span className="bf-account-avatar"><UserRound size={17} aria-hidden="true"/></span><span className="bf-account-copy"><strong>{user?.fullName || copy.profile}</strong><small>{user?.district ? `${user.district}${user.state ? `, ${user.state}` : ''}` : copy.settings}</small></span><ArrowUpRight className="bf-account-arrow" size={15} aria-hidden="true"/></Link>
    </div>
  </header>;
};
