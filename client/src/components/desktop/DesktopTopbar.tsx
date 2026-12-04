import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Languages, Sprout, Text, UserRound, MessageSquareText } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.js';
import { useDataSaver } from '../../context/DataSaverContext.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { useAccessibility } from '../../context/AccessibilityContext.js';

const ROUTE_TITLES: Record<string, { en: string; hi: string; bn: string }> = {
  '/dashboard': { en: 'Farmer Dashboard', hi: 'किसान डैशबोर्ड', bn: 'কৃষক ড্যাশবোর্ড' },
  '/home': { en: 'Platform Overview', hi: 'प्लेटफ़ॉर्म अवलोकन', bn: 'প্ল্যাটফর্ম বিবরণ' },
  '/sih/smart-mandi': { en: 'Live Mandi & Price Engine', hi: 'लाइव मंडी और मूल्य इंजन', bn: 'লাইভ মাণ্ডি ও মূল্য ইঞ্জিন' },
  '/calculator': { en: 'Net Profit Calculator', hi: 'शुद्ध लाभ कैलकुलेटर', bn: 'নিট লাভ ক্যালকুলেটর' },
  '/marketplace': { en: 'Crop Listings & Marketplace', hi: 'फसल बाज़ार', bn: 'ফসলের তালিকা ও বাজার' },
  '/groupbuying': { en: 'Group Buying & Input Pooling', hi: 'सामूहिक खरीद', bn: 'সমবায়ে কেনা' },
  '/farmer-pooling/pools': { en: 'Shared Transport Pools', hi: 'साझा परिवहन पूल', bn: 'সমবায় পরিবহন পুল' },
  '/orders': { en: 'Orders & Delivery Tracker', hi: 'ऑर्डर और डिलीवरी', bn: 'অর্ডার ও ডেলিভারি' },
  '/sih/price-risk': { en: 'Before You Sow', hi: 'बुवाई से पहले', bn: 'বপনের আগে' },
  '/sih/climate-risk': { en: 'Climate Risk Advisory', hi: 'जलवायु जोखिम सलाह', bn: 'জলবায়ু ঝুঁকি পরামর্শ' },
  '/sih/field-mapping': { en: 'Field Mapping', hi: 'खेत मानचित्रण', bn: 'জমি ম্যাপিং' },
  '/sih/crop-insurance': { en: 'Crop Insurance', hi: 'फसल बीमा', bn: 'ফসল বিমা' },
  '/sih/sahayak': { en: 'Sahayak AI Assistant', hi: 'सहायक AI', bn: 'সহায়ক AI' },
  '/scanner': { en: 'Crop Health Scan', hi: 'फसल स्वास्थ्य जाँच', bn: 'ফসল স্বাস্থ্য স্ক্যান' },
  '/crop-roadmap': { en: 'Crop Calendar', hi: 'फसल कैलेंडर', bn: 'ফসল ক্যালেন্ডার' },
  '/records': { en: 'Farm Records', hi: 'खेत रिकॉर्ड', bn: 'খামারের নথি' },
  '/schemes': { en: 'Government Schemes', hi: 'सरकारी योजनाएँ', bn: 'সরকারি প্রকল্প' },
  '/loan-eligibility': { en: 'Credit & Loan Eligibility', hi: 'ऋण पात्रता', bn: 'ঋণ যোগ্যতা' },
  '/profile': { en: 'Farmer Profile & Settings', hi: 'प्रोफ़ाइल और सेटिंग', bn: 'প্রোফাইল ও সেটিংস' },
};

export const DesktopTopbar: React.FC = () => {
  const { user } = useAuth();
  const { dataSaverMode, toggleDataSaverMode } = useDataSaver();
  const { language, setLanguage } = useLanguage();
  const { fontSize, increaseFontSize, decreaseFontSize } = useAccessibility();
  const location = useLocation();

  const lang = (language === 'hi' || language === 'bn' ? language : 'en') as 'en' | 'hi' | 'bn';
  const matchedKey = Object.keys(ROUTE_TITLES).find((k) => location.pathname.startsWith(k));
  const pageTitle = matchedKey
    ? ROUTE_TITLES[matchedKey][lang]
    : 'BharatFarm';

  return (
    <header className="desktop-topbar">
      {/* Left: Breadcrumb / Current Page Context */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
        <span style={{ fontSize: '0.8rem', color: 'var(--bf-muted-grey)', fontWeight: 500 }}>
          BharatFarm
        </span>
        <span style={{ color: 'var(--bf-border-strong)' }}>/</span>
        <h1
          style={{
            margin: 0,
            fontSize: '1.05rem',
            fontWeight: 700,
            color: 'var(--bf-charcoal)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {pageTitle}
        </h1>
      </div>

      {/* Right: Functional Controls */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
        {/* Quick Ask Sahayak */}
        <Link
          to="/sih/sahayak"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '7px 12px',
            borderRadius: '8px',
            backgroundColor: 'var(--bf-fresh-green)',
            color: 'var(--bf-forest-green)',
            fontSize: '0.82rem',
            fontWeight: 600,
            textDecoration: 'none',
          }}
        >
          <MessageSquareText size={15} />
          <span>{lang === 'hi' ? 'सहायक' : lang === 'bn' ? 'সহায়ক' : 'Ask Sahayak'}</span>
        </Link>

        {/* Text Size */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            border: '1px solid var(--bf-border)',
            borderRadius: '8px',
            backgroundColor: '#FFFFFF',
            padding: '2px',
          }}
          aria-label="Text size"
        >
          <button
            type="button"
            onClick={decreaseFontSize}
            disabled={fontSize === 'sm'}
            aria-label="Decrease text size"
            style={{
              border: 'none',
              background: 'transparent',
              padding: '4px 8px',
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: fontSize === 'sm' ? 'not-allowed' : 'pointer',
              color: fontSize === 'sm' ? 'var(--bf-muted-grey)' : 'var(--bf-charcoal)',
            }}
          >
            A−
          </button>
          <Text size={13} style={{ color: 'var(--bf-muted-grey)' }} />
          <button
            type="button"
            onClick={increaseFontSize}
            disabled={fontSize === 'lg'}
            aria-label="Increase text size"
            style={{
              border: 'none',
              background: 'transparent',
              padding: '4px 8px',
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: fontSize === 'lg' ? 'not-allowed' : 'pointer',
              color: fontSize === 'lg' ? 'var(--bf-muted-grey)' : 'var(--bf-charcoal)',
            }}
          >
            A+
          </button>
        </div>

        {/* Language Selector */}
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            border: '1px solid var(--bf-border)',
            borderRadius: '8px',
            backgroundColor: '#FFFFFF',
            padding: '6px 10px',
            fontSize: '0.82rem',
            fontWeight: 600,
            color: 'var(--bf-charcoal)',
            cursor: 'pointer',
          }}
        >
          <Languages size={15} style={{ color: 'var(--bf-leaf-green)' }} />
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            aria-label="Language"
            style={{
              border: 'none',
              background: 'transparent',
              fontSize: '0.82rem',
              fontWeight: 600,
              color: 'var(--bf-charcoal)',
              outline: 'none',
              cursor: 'pointer',
            }}
          >
            <option value="en">English</option>
            <option value="hi">हिन्दी</option>
            <option value="bn">বাংলা</option>
          </select>
        </label>

        {/* Data Saver */}
        <button
          type="button"
          onClick={toggleDataSaverMode}
          aria-pressed={dataSaverMode}
          title={dataSaverMode ? 'Data saver: ON' : 'Data saver: OFF'}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '34px',
            height: '34px',
            borderRadius: '8px',
            border: `1px solid ${dataSaverMode ? 'var(--bf-leaf-green)' : 'var(--bf-border)'}`,
            backgroundColor: dataSaverMode ? 'var(--bf-fresh-green)' : '#FFFFFF',
            color: dataSaverMode ? 'var(--bf-forest-green)' : 'var(--bf-muted-grey)',
            cursor: 'pointer',
          }}
        >
          <Sprout size={16} />
        </button>

        {/* User Profile */}
        <Link
          to="/profile"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '5px 10px 5px 6px',
            borderRadius: '999px',
            border: '1px solid var(--bf-border)',
            backgroundColor: '#FFFFFF',
            textDecoration: 'none',
            color: 'var(--bf-charcoal)',
            fontSize: '0.82rem',
            fontWeight: 600,
          }}
        >
          <span
            style={{
              width: '26px',
              height: '26px',
              borderRadius: '50%',
              backgroundColor: 'var(--bf-forest-green)',
              color: '#FFFFFF',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <UserRound size={14} />
          </span>
          <span>{user?.fullName?.split(' ')[0] || (lang === 'hi' ? 'प्रोफ़ाइल' : lang === 'bn' ? 'প্রোফাইল' : 'Profile')}</span>
        </Link>
      </div>
    </header>
  );
};
