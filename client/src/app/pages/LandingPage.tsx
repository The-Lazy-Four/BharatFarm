import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Camera,
  CloudRain,
  Languages,
  MapPin,
  ShieldCheck,
  ShoppingBag,
  Sprout,
  Store,
  Truck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { useIsMobile } from '../../hooks/useIsMobile.js';
import { MobileLandingPage } from '../../components/mobile/MobileLandingPage.js';
import { InstitutionalFooter } from '../../components/layout/InstitutionalFooter.js';

const stories = [
  {
    number: '01',
    image: '/assets/images/unsplash/climate-weather-field.jpg',
    route: '/sih/climate-risk',
  },
  {
    number: '02',
    image: '/assets/images/unsplash/field-mapping-aerial.jpg',
    route: '/sih/field-mapping',
  },
  {
    number: '03',
    image: '/assets/images/unsplash/transport-truck.jpg',
    route: '/sih/smart-mandi',
  },
] as const;

const featureCards = [
  {
    id: 'weather',
    icon: CloudRain,
    image: '/assets/images/unsplash/climate-weather-field.jpg',
    route: '/sih/climate-risk',
  },
  {
    id: 'scanner',
    icon: Camera,
    image: '/assets/images/unsplash/before-you-sow.jpg',
    route: '/scanner',
  },
  {
    id: 'mandi',
    icon: Store,
    image: '/assets/images/unsplash/mandi-produce.jpg',
    route: '/sih/smart-mandi',
  },
  {
    id: 'mapping',
    icon: MapPin,
    image: '/assets/images/unsplash/field-mapping-aerial.jpg',
    route: '/sih/field-mapping',
  },
  {
    id: 'seeds',
    icon: ShoppingBag,
    image: '/assets/images/unsplash/farmer-essentials-seeds.jpg',
    route: '/group-buying',
  },
  {
    id: 'insurance',
    icon: ShieldCheck,
    image: '/assets/images/unsplash/crop-insurance.jpg',
    route: '/sih/crop-risk-insurance',
  },
  {
    id: 'transport',
    icon: Truck,
    image: '/assets/images/unsplash/transport-truck.jpg',
    route: '/orders',
  },
  {
    id: 'krishibot',
    icon: Bot,
    image: '/assets/images/unsplash/home-farmer-hero.jpg',
    route: '/krishibot',
  },
] as const;

const copy = {
  en: {
    eyebrow: 'BHARATFARM · SIMPLE TOOLS FOR EVERY FARMER',
    title: 'Grow better.',
    highlight: 'Sell smarter.',
    subtitle: 'Weather, crop scan, mandi rates, and transport — all in one easy place.',
    primary: 'Open Farm',
    secondary: 'See Tools',
    toolsEyebrow: 'EVERYTHING YOU NEED',
    toolsTitle: 'Pick a tool to start',
    toolsText: 'Tap any box below. Simple steps, clear answers.',
    chapter: 'SEASON GUIDE',
    chapterTitle: 'Three steps. One season.',
    chapterText: 'Plan before sowing, care while growing, and sell at the right price.',
    final: 'Ready for your next harvest?',
    finalText: 'Sign in or create your free farmer account in seconds.',
    signIn: 'Sign in',
    register: 'Create account',
    skip: 'Skip to content',
    language: 'Language',
    openTool: 'Open',
  },
  hi: {
    eyebrow: 'BHARATFARM · हर किसान के लिए आसान औज़ार',
    title: 'बेहतर उगाएँ।',
    highlight: 'समझदारी से बेचें।',
    subtitle: 'मौसम, फसल जाँच, मंडी भाव और ढुलाई — सब एक आसान जगह पर।',
    primary: 'खेत खोलें',
    secondary: 'औज़ार देखें',
    toolsEyebrow: 'आपकी सभी ज़रूरतें',
    toolsTitle: 'शुरू करने के लिए चुनें',
    toolsText: 'किसी भी बॉक्स पर क्लिक करें। आसान कदम, साफ जवाब।',
    chapter: 'मौसम गाइड',
    chapterTitle: 'तीन कदम। एक पूरा मौसम।',
    chapterText: 'बुवाई से पहले योजना, फसल की देखभाल और सही दाम पर बिक्री।',
    final: 'अगली फसल के लिए तैयार हैं?',
    finalText: 'लॉग इन करें या कुछ सेकंड में अपना मुफ़्त खाता बनाएँ।',
    signIn: 'लॉग इन',
    register: 'खाता बनाएँ',
    skip: 'मुख्य सामग्री पर जाएँ',
    language: 'भाषा',
    openTool: 'खोलें',
  },
  bn: {
    eyebrow: 'BHARATFARM · প্রতিটি কৃষকের জন্য সহজ সরঞ্জাম',
    title: 'ভালো ফলন।',
    highlight: 'সঠিক দামে বিক্রি।',
    subtitle: 'আবহাওয়া, ফসল পরীক্ষা, মাণ্ডি দর ও পরিবহন — সব এক সহজ জায়গায়।',
    primary: 'খামার খুলুন',
    secondary: 'সরঞ্জাম দেখুন',
    toolsEyebrow: 'আপনার সব প্রয়োজন',
    toolsTitle: 'শুরু করতে বেছে নিন',
    toolsText: 'যেকোনো বক্সে ক্লিক করুন। সহজ ধাপ, স্পষ্ট উত্তর।',
    chapter: 'মরসুম গাইড',
    chapterTitle: 'তিনটি ধাপ। একটি মরসুম।',
    chapterText: 'বোনার আগে পরিকল্পনা, চাষের যত্ন এবং সঠিক দামে বিক্রি।',
    final: 'পরের ফসলের জন্য প্রস্তুত?',
    finalText: 'লগ ইন করুন অথবা কয়েক সেকেন্ডে ফ্রি অ্যাকাউন্ট খুলুন।',
    signIn: 'লগ ইন',
    register: 'অ্যাকাউন্ট খুলুন',
    skip: 'মূল বিষয়বস্তুতে যান',
    language: 'ভাষা',
    openTool: 'খুলুন',
  },
} as const;

const featureCardText = {
  en: {
    weather: ['Weather & Rain', '7-day local rain & heat alerts'],
    scanner: ['Leaf Scanner', 'Photo check for crop disease'],
    mandi: ['Mandi Prices', 'Today’s live market rates'],
    mapping: ['Field Map', 'Measure land & soil health'],
    seeds: ['Seeds & Group Buy', 'Save money buying together'],
    insurance: ['Crop Insurance', 'Check cover & farm loans'],
    transport: ['Shared Transport', 'Book trucks for your harvest'],
    krishibot: ['KrishiBot AI', 'Ask any farm question by voice'],
  },
  hi: {
    weather: ['मौसम और बारिश', '7 दिन की बारिश और गर्मी की चेतावनी'],
    scanner: ['पत्ती स्कैनर', 'फोटो से फसल रोग की जाँच'],
    mandi: ['मंडी भाव', 'आज के ताज़ा बाज़ार दाम'],
    mapping: ['खेत का नक्शा', 'ज़मीन मापें और मिट्टी जाँचें'],
    seeds: ['बीज और समूह खरीद', 'साथ मिलकर सस्ते में खरीदें'],
    insurance: ['फसल बीमा', 'बीमा और किसान लोन देखें'],
    transport: ['साझा ढुलाई', 'फसल के लिए ट्रक बुक करें'],
    krishibot: ['कृषिबॉट AI', 'बोलकर खेती का कोई भी सवाल पूछें'],
  },
  bn: {
    weather: ['আবহাওয়া ও বৃষ্টি', '৭ দিনের বৃষ্টি ও তাপমাত্রার সতর্কতা'],
    scanner: ['পাতা স্ক্যানার', 'ছবি তুলে ফসলের রোগ দেখুন'],
    mandi: ['মাণ্ডি দর', 'আজকের তাজা বাজার দর'],
    mapping: ['ক্ষেতের মানচিত্র', 'জমি মাপুন ও মাটি পরীক্ষা করুন'],
    seeds: ['বীজ ও যৌথ কেনাকাটা', 'একসাথে কিনে খরচ কমান'],
    insurance: ['ফসল বীমা', 'বীমা ও কৃষি ঋণ দেখুন'],
    transport: ['যৌথ পরিবহন', 'ফসলের জন্য ট্রাক বুক করুন'],
    krishibot: ['কৃষিবট AI', 'কথা বলে চাষের যেকোনো প্রশ্ন করুন'],
  },
} as const;

const storyTranslations = {
  en: [
    ['PLAN', 'Check weather before you sow.', 'Know rain, soil, and price risk early.', 'Open Weather'],
    ['GROW', 'Spot crop issues fast.', 'Scan leaves and track your field.', 'Open Field Map'],
    ['SELL', 'Get the best mandi price.', 'Compare rates and book shared transport.', 'Open Mandi'],
  ],
  hi: [
    ['योजना', 'बुवाई से पहले मौसम देखें।', 'बारिश, मिट्टी और कीमत का जोखिम पहले जानें।', 'मौसम देखें'],
    ['खेती', 'फसल की समस्या तुरंत पकड़ें।', 'पत्ती स्कैन करें और खेत का रिकॉर्ड रखें।', 'नक्शा देखें'],
    ['बिक्री', 'मंडी में सही दाम पाएँ।', 'भाव की तुलना करें और साझा ट्रक बुक करें।', 'मंडी देखें'],
  ],
  bn: [
    ['পরিকল্পনা', 'বোনার আগে আবহাওয়া দেখুন।', 'বৃষ্টি, মাটি ও দামের ঝুঁকি আগেই জানুন।', 'আবহাওয়া দেখুন'],
    ['চাষ', 'ফসলের সমস্যা দ্রুত ধরুন।', 'পাতা স্ক্যান করুন ও ক্ষেতের হিসাব রাখুন।', 'মানচিত্র দেখুন'],
    ['বিক্রি', 'মাণ্ডিতে সেরা দাম পান।', 'দর তুলনা করুন ও যৌথ ট্রাক বুক করুন।', 'মাণ্ডি দেখুন'],
  ],
} as const;

export const LandingPage: React.FC = () => {
  const isMobile = useIsMobile();
  const { user, isLoading } = useAuth();
  const { language, setLanguage } = useLanguage();
  const siteRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isMobile) return;
    const root = siteRef.current;
    if (!root) return;

    let rafId = 0;
    const updateScrollVars = () => {
      rafId = 0;
      const scrollY = window.scrollY || 0;
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const progress = Math.min(1, Math.max(0, scrollY / maxScroll));
      const heroProgress = Math.min(1, Math.max(0, scrollY / 680));

      root.style.setProperty('--scroll-progress', progress.toFixed(4));
      root.style.setProperty('--hero-scroll', scrollY.toFixed(1));
      root.style.setProperty('--hero-progress', heroProgress.toFixed(4));
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateScrollVars);
      }
    };

    updateScrollVars();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.14, rootMargin: '0px 0px -40px 0px' }
    );

    const revealEls = root.querySelectorAll('[data-reveal]');
    revealEls.forEach((el) => observer.observe(el));

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [isMobile]);

  if (isMobile) return <MobileLandingPage />;

  const text = copy[language];
  const cardsText = featureCardText[language];
  const workspacePath = user && !isLoading ? '/dashboard' : '/login';
  const workspaceLabel =
    user && !isLoading
      ? language === 'hi'
        ? 'डैशबोर्ड खोलें'
        : language === 'bn'
          ? 'ড্যাশবোর্ড খুলুন'
          : 'Open dashboard'
      : text.primary;

  return (
    <div className="bf-story-site" ref={siteRef}>
      <div className="bf-scroll-progress" aria-hidden="true" />
      <a className="bf-story-skip" href="#story-main">
        {text.skip}
      </a>

      <header className="bf-story-header">
        <Link className="bf-story-brand" to="/" aria-label="BharatFarm home">
          <img src="/logo.png" alt="" />
          <span>
            <strong>BharatFarm</strong>
            <small>Farm tools, in one place</small>
          </span>
        </Link>

        <nav aria-label="Main navigation">
          {(language === 'hi'
            ? ['औज़ार', 'मौसम गाइड', 'शुरू करें']
            : language === 'bn'
              ? ['সরঞ্জাম', 'মরসুম গাইড', 'শুরু করুন']
              : ['Farm Tools', 'Season Guide', 'Get Started']
          ).map((label, i) => (
            <a key={i} href={['#tools', '#chapters', '#start'][i]}>
              {label}
            </a>
          ))}
        </nav>

        <div className="bf-story-actions">
          <label>
            <Languages size={16} />
            <span className="sr-only">{text.language}</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              aria-label={text.language}
            >
              <option value="en">English</option>
              <option value="hi">हिन्दी</option>
              <option value="bn">বাংলা</option>
            </select>
          </label>
          {user && !isLoading ? (
            <Link className="bf-story-register" to="/dashboard">
              {workspaceLabel}
              <ArrowUpRight size={15} />
            </Link>
          ) : (
            <>
              <Link className="bf-story-login" to="/login">
                {text.signIn}
              </Link>
              <Link className="bf-story-register" to="/register">
                {text.register}
                <ArrowUpRight size={15} />
              </Link>
            </>
          )}
        </div>
      </header>

      <main id="story-main">
        <section className="bf-story-hero" id="story">
          <img
            className="bf-hero-parallax-img"
            src="/assets/images/unsplash/home-farmer-hero.jpg"
            alt="A farmer looking across a green field in the morning light"
          />
          <div className="bf-story-hero-shade" />
          <div className="bf-story-hero-copy bf-hero-parallax-copy">
            <span className="bf-story-eyebrow">
              <Sprout size={15} />
              {text.eyebrow}
            </span>
            <h1>
              {text.title}
              <br />
              <em>{text.highlight}</em>
            </h1>
            <p>{text.subtitle}</p>
            <div>
              <Link to={workspacePath} className="bf-story-primary">
                {workspaceLabel}
                <ArrowRight size={17} />
              </Link>
              <a className="bf-story-scroll" href="#tools">
                {text.secondary}
                <ArrowDown size={15} />
              </a>
            </div>
          </div>
          <span className="bf-story-caption">BHARATFARM · BUILT FOR INDIAN FARMERS</span>
        </section>

        <section className="bf-tools-section" id="tools">
          <div className="bf-tools-header" data-reveal="up">
            <span className="bf-story-index">{text.toolsEyebrow}</span>
            <h2>{text.toolsTitle}</h2>
            <p>{text.toolsText}</p>
          </div>

          <div className="bf-tools-grid">
            {featureCards.map((card, idx) => {
              const Icon = card.icon;
              const [cardTitle, cardDesc] = cardsText[card.id];
              return (
                <Link
                  key={card.id}
                  to={card.route}
                  className="bf-tool-card"
                  data-reveal="up"
                  style={{ '--reveal-delay': `${idx * 70}ms` } as React.CSSProperties}
                >
                  <img src={card.image} alt={cardTitle} loading="lazy" />
                  <div className="bf-tool-card-overlay" />
                  <div className="bf-tool-card-top">
                    <span className="bf-tool-icon">
                      <Icon size={18} />
                    </span>
                    <span className="bf-tool-open">
                      {text.openTool}
                      <ArrowUpRight size={14} />
                    </span>
                  </div>
                  <div className="bf-tool-card-body">
                    <h3>{cardTitle}</h3>
                    <p>{cardDesc}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        <section className="bf-story-intro" id="about" data-reveal="up">
          <span className="bf-story-index">01 / {text.chapter}</span>
          <h2>{text.chapterTitle}</h2>
          <p>{text.chapterText}</p>
        </section>

        <section className="bf-story-chapters" id="chapters">
          {stories.map((story, index) => {
            const storyText = storyTranslations[language][index];
            return (
              <article
                className={index % 2 ? 'bf-story-chapter is-reversed' : 'bf-story-chapter'}
                key={story.number}
                data-reveal={index % 2 ? 'right' : 'left'}
              >
                <div className="bf-story-chapter-image">
                  <img src={story.image} alt={storyText[1]} loading="lazy" />
                  <span>
                    {storyText[0]} / {story.number}
                  </span>
                </div>
                <div className="bf-story-chapter-copy">
                  <span>
                    {story.number} — {storyText[0]}
                  </span>
                  <h3>{storyText[1]}</h3>
                  <p>{storyText[2]}</p>
                  <Link to={story.route}>
                    {storyText[3]}
                    <ArrowUpRight size={16} />
                  </Link>
                </div>
              </article>
            );
          })}
        </section>

        <section className="bf-story-cta" id="start" data-reveal="scale">
          <span>BHARATFARM · YOUR FARM, YOUR PACE</span>
          <h2>{text.final}</h2>
          <p>{text.finalText}</p>
          <div>
            {user && !isLoading ? (
              <Link to="/dashboard">
                {workspaceLabel}
                <ArrowRight size={16} />
              </Link>
            ) : (
              <>
                <Link to="/login">
                  {text.signIn}
                  <ArrowRight size={16} />
                </Link>
                <Link to="/register">
                  {text.register}
                  <ArrowUpRight size={16} />
                </Link>
              </>
            )}
          </div>
        </section>
      </main>

      <InstitutionalFooter />
    </div>
  );
};
