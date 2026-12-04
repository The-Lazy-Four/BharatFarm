import React from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext.js';

export const DesktopFooter: React.FC = () => {
  const { language, setLanguage } = useLanguage();
  const lang = (language === 'hi' || language === 'bn' ? language : 'en') as 'en' | 'hi' | 'bn';
  const year = new Date().getFullYear();

  const copy = {
    en: {
      desc: 'Practical digital infrastructure for Indian farmers — live mandi prices, net profit calculation, shared transport, and AI advisory.',
      col2: 'Farmer Services',
      col3: 'Farm Intelligence',
      col4: 'Support',
      links2: [
        { to: '/sih/smart-mandi', label: 'Live Mandi' },
        { to: '/calculator', label: 'Net Profit Calculator' },
        { to: '/marketplace', label: 'Crop Listings' },
        { to: '/farmer-pooling/pools', label: 'Shared Transport' },
      ],
      links3: [
        { to: '/sih/climate-risk', label: 'Climate Risk' },
        { to: '/sih/field-mapping', label: 'Field Mapping' },
        { to: '/sih/price-risk', label: 'Before You Sow' },
        { to: '/sih/crop-insurance', label: 'Crop Insurance' },
      ],
      links4: [
        { to: '/sih/sahayak', label: 'Sahayak AI' },
        { to: '/schemes', label: 'Govt Schemes' },
        { to: '/records', label: 'Farm Records' },
        { to: '/profile', label: 'Account Settings' },
      ],
      rights: `© ${year} BharatFarm. Built for Indian Agriculture.`,
    },
    hi: {
      desc: 'भारतीय किसानों के लिए व्यावहारिक डिजिटल मंच — लाइव मंडी भाव, शुद्ध लाभ गणना, साझा परिवहन और AI सलाह।',
      col2: 'किसान सेवाएँ',
      col3: 'खेत बुद्धिमत्ता',
      col4: 'सहायता',
      links2: [
        { to: '/sih/smart-mandi', label: 'लाइव मंडी' },
        { to: '/calculator', label: 'शुद्ध लाभ कैलकुलेटर' },
        { to: '/marketplace', label: 'फसल बाज़ार' },
        { to: '/farmer-pooling/pools', label: 'साझा परिवहन' },
      ],
      links3: [
        { to: '/sih/climate-risk', label: 'जलवायु जोखिम' },
        { to: '/sih/field-mapping', label: 'खेत मानचित्रण' },
        { to: '/sih/price-risk', label: 'बुवाई से पहले' },
        { to: '/sih/crop-insurance', label: 'फसल बीमा' },
      ],
      links4: [
        { to: '/sih/sahayak', label: 'सहायक AI' },
        { to: '/schemes', label: 'सरकारी योजनाएँ' },
        { to: '/records', label: 'खेत रिकॉर्ड' },
        { to: '/profile', label: 'खाता सेटिंग' },
      ],
      rights: `© ${year} BharatFarm. भारतीय कृषि के लिए निर्मित।`,
    },
    bn: {
      desc: 'ভারতীয় কৃষকদের জন্য ব্যবহারিক ডিজিটাল প্ল্যাটফর্ম — লাইভ মাণ্ডি দর, নিট লাভের হিসাব, সমবায় পরিবহন ও AI পরামর্শ।',
      col2: 'কৃষক পরিষেবা',
      col3: 'খামার বুদ্ধিমত্তা',
      col4: 'সহায়তা',
      links2: [
        { to: '/sih/smart-mandi', label: 'লাইভ মাণ্ডি' },
        { to: '/calculator', label: 'নিট লাভ ক্যালকুলেটর' },
        { to: '/marketplace', label: 'ফসলের তালিকা' },
        { to: '/farmer-pooling/pools', label: 'সমবায় পরিবহন' },
      ],
      links3: [
        { to: '/sih/climate-risk', label: 'জলবায়ু ঝুঁকি' },
        { to: '/sih/field-mapping', label: 'জমি ম্যাপিং' },
        { to: '/sih/price-risk', label: 'বপনের আগে' },
        { to: '/sih/crop-insurance', label: 'ফসল বিমা' },
      ],
      links4: [
        { to: '/sih/sahayak', label: 'সহায়ক AI' },
        { to: '/schemes', label: 'সরকারি প্রকল্প' },
        { to: '/records', label: 'খামারের নথি' },
        { to: '/profile', label: 'অ্যাকাউন্ট সেটিংস' },
      ],
      rights: `© ${year} BharatFarm. ভারতীয় কৃষির জন্য নির্মিত।`,
    },
  }[lang];

  return (
    <footer className="desktop-footer">
      <div
        style={{
          maxWidth: 'var(--bf-content-max-width)',
          margin: '0 auto',
          padding: '32px 32px 20px',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1.5fr 1fr 1fr 1fr',
            gap: '32px',
            paddingBottom: '24px',
            borderBottom: '1px solid var(--bf-border)',
          }}
        >
          {/* Col 1: BharatFarm */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
              <img
                src="/logo.png"
                alt="BharatFarm"
                style={{ width: '32px', height: '32px', borderRadius: '8px', objectFit: 'contain' }}
              />
              <span style={{ fontWeight: 800, fontSize: '1.1rem', color: 'var(--bf-forest-green)' }}>
                Bharat<span style={{ color: 'var(--bf-leaf-green)' }}>Farm</span>
              </span>
            </div>
            <p style={{ margin: 0, fontSize: '0.84rem', lineHeight: 1.55, color: 'var(--bf-muted-grey)', maxWidth: '300px' }}>
              {copy.desc}
            </p>
          </div>

          {/* Col 2: Farmer Services */}
          <div>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--bf-forest-green)', marginBottom: '12px' }}>
              {copy.col2}
            </div>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {copy.links2.map((item) => (
                <li key={item.to}>
                  <Link to={item.to} style={{ textDecoration: 'none', fontSize: '0.84rem', color: 'var(--bf-muted-grey)' }}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 3: Farm Intelligence */}
          <div>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--bf-forest-green)', marginBottom: '12px' }}>
              {copy.col3}
            </div>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {copy.links3.map((item) => (
                <li key={item.to}>
                  <Link to={item.to} style={{ textDecoration: 'none', fontSize: '0.84rem', color: 'var(--bf-muted-grey)' }}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 4: Support */}
          <div>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--bf-forest-green)', marginBottom: '12px' }}>
              {copy.col4}
            </div>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {copy.links4.map((item) => (
                <li key={item.to}>
                  <Link to={item.to} style={{ textDecoration: 'none', fontSize: '0.84rem', color: 'var(--bf-muted-grey)' }}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Bottom Strip */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: '14px',
            fontSize: '0.78rem',
            color: 'var(--bf-muted-grey)',
          }}
        >
          <span>{copy.rights}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button
              type="button"
              onClick={() => setLanguage('en')}
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: '0.78rem', fontWeight: lang === 'en' ? 700 : 400, color: lang === 'en' ? 'var(--bf-forest-green)' : 'var(--bf-muted-grey)' }}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLanguage('hi')}
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: '0.78rem', fontWeight: lang === 'hi' ? 700 : 400, color: lang === 'hi' ? 'var(--bf-forest-green)' : 'var(--bf-muted-grey)' }}
            >
              हिन्दी
            </button>
            <button
              type="button"
              onClick={() => setLanguage('bn')}
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: '0.78rem', fontWeight: lang === 'bn' ? 700 : 400, color: lang === 'bn' ? 'var(--bf-forest-green)' : 'var(--bf-muted-grey)' }}
            >
              বাংলা
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};
