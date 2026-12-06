import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowRight, ArrowUpRight, MapPin, Sprout } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.js';
import { useIsMobile } from '../../hooks/useIsMobile.js';
import { MobileModuleHomePage } from '../../components/mobile/MobileModuleHomePage.js';
import { Header } from '../../components/layout/Header.js';
import { Sidebar } from '../../components/layout/Sidebar.js';
import { InstitutionalFooter } from '../../components/layout/InstitutionalFooter.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { PriceRiskService } from '../../modules/sih/price-risk/priceRisk.service.js';

const shortcuts = [
  { number: '01', title: 'Read the market', text: 'Compare today’s reported mandi prices.', path: '/sih/smart-mandi', icon: 'monitoring', tone: 'market' },
  { number: '02', title: 'Move the harvest', text: 'Find an open transport pool or start one.', path: '/farmer-pooling/pools', icon: 'local_shipping', tone: 'transport' },
  { number: '03', title: 'Plan the season', text: 'Check climate and crop price guidance.', path: '/sih/climate-risk', icon: 'partly_cloudy_day', tone: 'climate' },
];

const tools = [
  { label: 'Live Mandi', category: 'MARKETS', title: 'Know what the market reported.', path: '/sih/smart-mandi', icon: 'monitoring', image: '/assets/images/unsplash/mandi-produce.jpg' },
  { label: 'Group Selling', category: 'SELL TOGETHER', title: 'Bring nearby harvests to market.', path: '/sih/smart-mandi?tab=sell', icon: 'groups', image: '/assets/images/unsplash/farmer-essentials-seeds.jpg' },
  { label: 'Group Transport', category: 'LOGISTICS', title: 'Share a trip for your crop.', path: '/farmer-pooling/pools', icon: 'local_shipping', image: '/assets/images/unsplash/transport-truck.jpg' },
  { label: 'Climate & Weather', category: 'FIELD DECISIONS', title: 'Open a forecast for your area.', path: '/sih/climate-risk', icon: 'partly_cloudy_day', image: '/assets/images/unsplash/climate-weather-field.jpg' },
  { label: 'Before You Sow', category: 'CROP PLANNING', title: 'Review crop price risk guidance.', path: '/sih/price-risk', icon: 'event_available', image: '/assets/images/unsplash/before-you-sow.jpg' },
  { label: 'Map My Fields', category: 'LAND', title: 'View and manage field boundaries.', path: '/sih/field-mapping', icon: 'map', image: '/assets/images/unsplash/field-mapping-aerial.jpg' },
  { label: 'Crop Insurance', category: 'COVER', title: 'Review crop verification tools.', path: '/sih/crop-insurance', icon: 'shield', image: '/assets/images/unsplash/crop-insurance.jpg' },
  { label: 'Ask Sahayak', category: 'FARM SUPPORT', title: 'Get help in your language.', path: '/sih/sahayak', icon: 'forum', image: '/assets/images/unsplash/home-farmer-hero.jpg' },
];

const getGreeting = () => {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
};

export const ModuleHomePage: React.FC = () => {
  const isMobile = useIsMobile();
  const { user } = useAuth();
  const { language } = useLanguage();
  const [registeredFarms, setRegisteredFarms] = useState<Awaited<ReturnType<typeof PriceRiskService.getFarmsAsync>>>([]);
  const [farmsLoading, setFarmsLoading] = useState(true);
  useEffect(() => {
    let active = true;
    PriceRiskService.getFarmsAsync().then((farms) => { if (active) setRegisteredFarms(farms); }).catch(() => { if (active) setRegisteredFarms([]); }).finally(() => { if (active) setFarmsLoading(false); });
    return () => { active = false; };
  }, []);

  if (isMobile) return <MobileModuleHomePage />;

  const firstName = user?.fullName?.trim().split(/\s+/)[0];
  const location = [user?.district, user?.state].filter(Boolean).join(', ');
  const greeting = language === 'hi' ? `नमस्ते${firstName ? `, ${firstName}` : ''}.` : language === 'bn' ? `নমস্কার${firstName ? `, ${firstName}` : ''}.` : `${getGreeting()}${firstName ? `, ${firstName}.` : '.'}`;
  const homeText = {
    en: { eyebrow: 'TOOLS FOR THE FARM, EVERY DAY', intro: 'Market signals, field guidance and farm services—together in one place, ready when you need them.', live: 'Explore live prices', workspace: 'Open farm workspace', location: 'YOUR LOCATION', addLocation: 'Add your location to personalize your workspace', day: 'Start with the tool that fits today’s work.', profile: 'Profile details', start: 'A / START HERE', startTitle: 'Three ways into your day.', pick: 'Pick up wherever you need.', kit: 'B / THE FARM TOOLKIT', kitTitle: 'From the first decision to the last mile.', kitText: 'Useful tools for planning, growing, trading and moving a harvest. Open a workspace to see current information.', story: 'C / FROM FIELD TO MARKET', storyTitle: 'A good harvest deserves a better route.', storyText: 'Check reported market prices, compare your options and find transport pools connected to your destination mandi.', storyLink: 'Explore group transport' },
    hi: { eyebrow: 'हर दिन, खेत के लिए उपयोगी औज़ार', intro: 'मंडी के संकेत, खेत की सलाह और कृषि सेवाएँ—ज़रूरत के समय एक ही जगह।', live: 'मंडी भाव देखें', workspace: 'खेत कार्यक्षेत्र खोलें', location: 'आपका स्थान', addLocation: 'व्यक्तिगत कार्यक्षेत्र के लिए अपना स्थान जोड़ें', day: 'आज के काम के अनुसार औज़ार चुनें।', profile: 'प्रोफ़ाइल विवरण', start: 'अ / यहाँ से शुरू करें', startTitle: 'आपके दिन की तीन शुरुआत।', pick: 'जहाँ ज़रूरत हो, वहीं से शुरू करें।', kit: 'ब / खेती के औज़ार', kitTitle: 'पहले फैसले से आख़िरी पड़ाव तक।', kitText: 'योजना, खेती, व्यापार और उपज की ढुलाई के औज़ार। मौजूदा जानकारी के लिए कार्यक्षेत्र खोलें।', story: 'स / खेत से बाज़ार तक', storyTitle: 'अच्छी उपज के लिए बेहतर रास्ता।', storyText: 'मंडी भाव देखें, विकल्पों की तुलना करें और गंतव्य मंडी तक साझा ढुलाई खोजें।', storyLink: 'सामूहिक ढुलाई देखें' },
    bn: { eyebrow: 'প্রতিদিন, খামারের কাজে সহায়ক সরঞ্জাম', intro: 'বাজারের খবর, ক্ষেতের পরামর্শ ও কৃষি পরিষেবা—প্রয়োজনের সময় এক জায়গায়।', live: 'মাণ্ডি দর দেখুন', workspace: 'খামার কর্মক্ষেত্র খুলুন', location: 'আপনার অবস্থান', addLocation: 'ব্যক্তিগত কর্মক্ষেত্রের জন্য অবস্থান যোগ করুন', day: 'আজকের কাজ অনুযায়ী সরঞ্জাম বেছে নিন।', profile: 'প্রোফাইলের তথ্য', start: '১ / এখান থেকে শুরু', startTitle: 'আপনার দিনের তিনটি পথ।', pick: 'যেখানে দরকার সেখান থেকেই শুরু করুন।', kit: '২ / খামারের সরঞ্জাম', kitTitle: 'প্রথম সিদ্ধান্ত থেকে শেষ ধাপ পর্যন্ত।', kitText: 'পরিকল্পনা, চাষ, কেনাবেচা ও ফসল পরিবহনের সরঞ্জাম। বর্তমান তথ্য পেতে কর্মক্ষেত্র খুলুন।', story: '৩ / ক্ষেত থেকে বাজার', storyTitle: 'ভালো ফসলের জন্য ভালো পথ দরকার।', storyText: 'মাণ্ডি দর দেখুন, বিকল্প তুলনা করুন এবং গন্তব্যে পৌঁছানোর যৌথ পরিবহন খুঁজুন।', storyLink: 'যৌথ পরিবহন দেখুন' },
  }[language];
  const localizedShortcuts = language === 'hi' ? [['मंडी भाव देखें', 'आज के उपलब्ध मंडी भाव की तुलना करें।'], ['उपज की ढुलाई', 'खुला ढुलाई समूह खोजें या बनाएँ।'], ['मौसम की योजना', 'मौसम और फसल की कीमत का जोखिम देखें।']] : language === 'bn' ? [['বাজারের খবর দেখুন', 'আজকের রিপোর্ট করা মাণ্ডি দর তুলনা করুন।'], ['ফসল পরিবহন', 'খোলা পরিবহন দল খুঁজুন বা তৈরি করুন।'], ['মরসুমের পরিকল্পনা', 'আবহাওয়া ও ফসলের দামের ঝুঁকি দেখুন।']] : null;
  const localizedTools = language === 'hi' ? ['आज की रिपोर्ट की गई कीमत जानें।', 'मिलकर उपज बाज़ार तक पहुँचाएँ।', 'फसल के लिए साझा सफ़र खोजें।', 'मौजूदा कृषि लिस्टिंग देखें।', 'साझा कृषि-इनपुट ऑर्डर देखें।', 'अपने क्षेत्र का पूर्वानुमान देखें।', 'बुवाई से पहले कीमत का जोखिम देखें।', 'खेत की सीमाएँ देखें और सँभालें।', 'फसल सत्यापन के औज़ार देखें।', 'अपनी भाषा में सहायता पाएँ।'] : language === 'bn' ? ['আজকের রিপোর্ট করা দর জানুন।', 'একসঙ্গে ফসল বাজারে নিন।', 'ফসলের জন্য যৌথ যাত্রা খুঁজুন।', 'বর্তমান কৃষি তালিকা দেখুন।', 'যৌথ কৃষি-উপকরণ অর্ডার দেখুন।', 'আপনার এলাকার পূর্বাভাস দেখুন।', 'বপনের আগে দামের ঝুঁকি দেখুন।', 'ক্ষেতের সীমানা দেখুন ও পরিচালনা করুন।', 'ফসল যাচাইয়ের সরঞ্জাম দেখুন।', 'নিজের ভাষায় সহায়তা নিন।'] : null;

  return (
    <div className="bf-desktop-shell bf-home-shell">
      <Header />
      <div className="bf-shell-body">
        <Sidebar />
        <div className="bf-shell-main-column">
          <main id="main-content" className="bf-home-content">
            <section className="bf-home-hero">
              <img className="bf-home-hero-image" src="/assets/images/unsplash/home-farmer-hero.jpg" alt="Sunlight across a cultivated field in India" />
              <div className="bf-home-hero-shade" />
              <div className="bf-home-hero-copy">
                <div className="bf-editorial-kicker"><Sprout size={15} /> {homeText.eyebrow}</div>
                <h1>{greeting}<br /><em>{language === 'hi' ? 'आपका अगला कदम' : language === 'bn' ? 'আপনার পরের পদক্ষেপ' : 'Your next move'}<br />{language === 'hi' ? 'यहीं से शुरू होता है।' : language === 'bn' ? 'এখান থেকেই শুরু।' : 'starts here.'}</em></h1>
                <p>{homeText.intro}</p>
                <div className="bf-home-hero-actions">
                  <Link className="bf-button-light" to="/sih/smart-mandi">{homeText.live} <ArrowRight size={17} /></Link>
                  <Link className="bf-text-link-light" to="/basic-needs">{language === 'hi' ? 'बुनियादी किसान सेवाएँ' : language === 'bn' ? 'মৌলিক কৃষক পরিষেবা' : 'Basic Farmer Needs'} <ArrowUpRight size={16} /></Link>
                </div>
              </div>
              <div className="bf-home-hero-caption">
                <span>{language === 'hi' ? 'आपका खेत, आपकी गति' : language === 'bn' ? 'আপনার খামার, আপনার গতি' : 'YOUR FARM, YOUR PACE'}</span>
                <span>01 — 03 <ArrowDown size={14} /></span>
              </div>
            </section>

            <section className="bf-home-context" aria-label="Farmer profile context">
              <div className="bf-home-context-place"><span className="bf-context-icon"><MapPin size={17} /></span><div><small>{homeText.location}</small><strong>{location || homeText.addLocation}</strong></div></div>
              <p>{homeText.day}</p>
              <Link to="/profile" aria-label={homeText.profile}>{homeText.profile} <ArrowUpRight size={15} /></Link>
            </section>

            <section aria-labelledby="desktop-farm-registration" style={{ display: 'grid', gridTemplateColumns: '1.35fr 1fr', gap: '1.5rem', alignItems: 'stretch', margin: '1.5rem 0', borderRadius: 22, overflow: 'hidden', border: '1px solid #D6E2D6', background: '#fff', boxShadow: '0 12px 30px rgba(21,55,47,.07)' }}>
              <div style={{ padding: '1.5rem 1.7rem' }}>
                <span style={{ color: '#36714D', fontSize: 11, fontWeight: 800, letterSpacing: '.09em' }}>FARM REGISTRATION</span>
                <h2 id="desktop-farm-registration" style={{ margin: '.35rem 0 .45rem', color: '#173B2B', fontSize: '1.55rem' }}>{farmsLoading ? 'Checking your farm profile…' : registeredFarms.length ? `${registeredFarms.length} farm${registeredFarms.length === 1 ? '' : 's'} registered` : 'Register your farm'}</h2>
                <p style={{ margin: '0 0 1.1rem', maxWidth: 560, color: '#52665B', lineHeight: 1.55 }}>{registeredFarms.length ? `${registeredFarms[0].farm_name} · ${[registeredFarms[0].district, registeredFarms[0].state].filter(Boolean).join(', ') || 'Location not added'} · ${registeredFarms[0].area_acres || 'Area not added'} acres` : 'Add your farm details once to unlock relevant crop risk insights, field recommendations and agricultural services.'}</p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><Link to="/sih/farmer-registration" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 16px', borderRadius: 11, background: '#17613B', color: '#fff', textDecoration: 'none', fontWeight: 750 }}>{registeredFarms.length ? 'Add another farm' : 'Register your farm'}</Link>{registeredFarms.length > 0 && <Link to="/sih/field-mapping" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 16px', borderRadius: 11, border: '1px solid #D6E2D6', color: '#244A34', textDecoration: 'none', fontWeight: 700 }}>View registered farms</Link>}</div>
              </div>
              <div style={{ minHeight: 190, background: 'linear-gradient(90deg,rgba(13,52,35,.12),rgba(13,52,35,.03)), url(/assets/images/unsplash/field-mapping-aerial.jpg) center/cover' }} role="img" aria-label="Farm fields seen from above" />
            </section>

            <section className="bf-home-shortcuts">
              <div className="bf-section-heading"><div><span className="bf-section-index">{homeText.start}</span><h2>{homeText.startTitle}</h2></div><span className="bf-section-note">{homeText.pick}</span></div>
              <div className="bf-shortcut-grid">
                {shortcuts.map((item) => <Link key={item.number} to={item.path} className={`bf-shortcut bf-shortcut-${item.tone}`}>
                  <span className="bf-shortcut-index">{item.number}</span>
                  <span className="material-symbols-outlined bf-shortcut-icon" aria-hidden="true">{item.icon}</span>
                  <span className="bf-shortcut-copy"><strong>{localizedShortcuts?.[Number(item.number) - 1][0] || item.title}</strong><small>{localizedShortcuts?.[Number(item.number) - 1][1] || item.text}</small></span>
                  <ArrowUpRight className="bf-shortcut-arrow" size={18} aria-hidden="true" />
                </Link>)}
              </div>
            </section>

            <section className="bf-home-tool-section">
              <div className="bf-section-heading"><div><span className="bf-section-index">{homeText.kit}</span><h2>{homeText.kitTitle}</h2></div><p className="bf-section-note">{homeText.kitText}</p></div>
              <div className="bf-tool-grid">
                {tools.map((tool, index) => <Link className={`bf-tool-card${index === 0 ? ' bf-tool-card-featured' : ''}`} to={tool.path} key={tool.label}>
                  <div className="bf-tool-image-wrap"><img src={tool.image} alt="" loading="lazy" /><span className="bf-tool-number">{String(index + 1).padStart(2, '0')}</span><span className="bf-tool-icon material-symbols-outlined" aria-hidden="true">{tool.icon}</span></div>
                  <div className="bf-tool-copy"><span>{tool.category}</span><h3>{localizedTools?.[index] || tool.title}</h3><div className="bf-tool-bottom"><strong>{language === 'hi' ? ['मंडी भाव','सामूहिक बिक्री','ढुलाई समूह','बाज़ार','सामूहिक खरीद','मौसम और जलवायु','बुवाई से पहले','मेरे खेत','फसल बीमा','सहायक से पूछें'][index] : language === 'bn' ? ['মাণ্ডি দর','সমবায়ে বিক্রি','পরিবহন দল','বাজার','সমবায়ে কেনা','আবহাওয়া ও জলবায়ু','বপনের আগে','আমার ক্ষেত','ফসল বিমা','সহায়ককে জিজ্ঞাসা'][index] : tool.label}</strong><ArrowUpRight size={17} aria-hidden="true" /></div></div>
                </Link>)}
              </div>
            </section>

            <section className="bf-home-story">
              <div className="bf-home-story-image"><img src="/assets/images/unsplash/transport-truck.jpg" alt="A produce truck travelling along a rural road" loading="lazy" /><span>FIELD TO MARKET / 03</span></div>
              <div className="bf-home-story-copy"><span className="bf-section-index">{homeText.story}</span><h2>{homeText.storyTitle}</h2><p>{homeText.storyText}</p><Link to="/farmer-pooling/pools">{homeText.storyLink} <ArrowRight size={17} /></Link></div>
            </section>
          </main>
          <InstitutionalFooter />
        </div>
      </div>
    </div>
  );
};
