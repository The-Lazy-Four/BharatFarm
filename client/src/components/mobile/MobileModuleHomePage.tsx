import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  MapPin,
  Store,
  Truck,
  CloudSun,
  Sprout,
  ChevronRight,
  User,
  Droplets,
  X,
  TrendingUp,
  ShieldCheck,
  MessageSquare,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { usePWA } from '../../context/PWAContext.js';
import { MobileBottomNav } from './MobileBottomNav.js';
import { PriceRiskService } from '../../modules/sih/price-risk/priceRisk.service.js';
import { ClimateRiskService } from '../../modules/sih/climate-risk/climateRisk.service.js';

interface HomeAction {
  title: string;
  subtitle: string;
  Icon: LucideIcon;
  to: string;
  bg: string;
  iconColor: string;
  image?: string;
  alt?: string;
}

export const MobileModuleHomePage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const tr = (key: string, fallback: string) => {
    const val = t(key);
    return !val || val === key ? fallback : val;
  };
  const { subscribeToNotifications, pushSubscription } = usePWA();

  const [showNotifDrawer, setShowNotifDrawer] = useState(false);
  const [notifStatus, setNotifStatus] = useState<string | null>(null);

  const [weatherLoading, setWeatherLoading] = useState(true);
  const [weatherTemp, setWeatherTemp] = useState<number | null>(null);
  const [weatherCondition, setWeatherCondition] = useState<string>('');
  const [rainProbability, setRainProbability] = useState<number | null>(null);

  const [registeredFarms, setRegisteredFarms] = useState<Awaited<ReturnType<typeof PriceRiskService.getFarmsAsync>>>([]);
  const [farmsLoading, setFarmsLoading] = useState(true);
  const [farmsUnavailable, setFarmsUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    PriceRiskService.getFarmsAsync()
      .then((farms) => { if (active) setRegisteredFarms(farms); })
      .catch(() => { if (active) setFarmsUnavailable(true); })
      .finally(() => { if (active) setFarmsLoading(false); });
    return () => { active = false; };
  }, []);

  const reg = registeredFarms[0];

  const farmerName = user?.fullName?.trim();
  const locationLabel = [reg?.district, reg?.state].filter(Boolean).join(', ') || 'Farm location unavailable';

  useEffect(() => {
    let isMounted = true;
    const loadWeather = async () => {
      if (!reg || reg.latitude == null || reg.longitude == null) {
        if (isMounted) setWeatherLoading(false);
        return;
      }
      try {
        const full = await ClimateRiskService.fetchFullAssessment(
          locationLabel,
          reg.primary_crops?.[0] || '',
          'Flowering',
          reg.latitude,
          reg.longitude
        );
        if (isMounted && full?.weather) {
          setWeatherTemp(Math.round(full.weather.temperatureCelsius ?? 28));
          setWeatherCondition(full.weather.condition || 'Clear');
          setRainProbability(full.weather.rainfallProbability ?? 0);
        }
      } catch {
        // Keep weather null if unavailable; do not fabricate data
      } finally {
        if (isMounted) setWeatherLoading(false);
      }
    };
    loadWeather();
    return () => {
      isMounted = false;
    };
  }, [locationLabel, reg?.primary_crops, reg?.latitude, reg?.longitude]);

  const handleEnableNotifications = async () => {
    try {
      await subscribeToNotifications();
      setNotifStatus('Notifications enabled for your farm alerts.');
    } catch {
      setNotifStatus('Could not enable notifications on this device.');
    }
  };

  const primaryActions: HomeAction[] = [
    {
      title: tr('mobileHome.liveMandi', 'Live Mandi Prices'),
      subtitle: tr('mobileHome.liveMandiSub', 'Official market rates & trends'),
      Icon: Store,
      to: '/sih/smart-mandi',
      bg: '#EEF5D9',
      iconColor: '#286B4B',
      image: '/assets/images/unsplash/mandi-produce.jpg',
      alt: 'Fresh agricultural produce at market',
    },
    {
      title: tr('mobileHome.groupTransport', 'Group Transport'),
      subtitle: tr('mobileHome.groupTransportSub', 'Share trucks & cut freight cost'),
      Icon: Truck,
      to: '/farmer-pooling/pools',
      bg: '#FFF3D6',
      iconColor: '#9E6314',
      image: '/assets/images/unsplash/transport-truck.jpg',
      alt: 'Agricultural transport truck',
    },
    {
      title: 'Before You Sow',
      subtitle: 'Crop price risk & sowing advice',
      Icon: TrendingUp,
      to: '/sih/price-risk',
      bg: '#EAF2FA',
      iconColor: '#2F5D8C',
      image: '/assets/images/unsplash/before-you-sow.jpg',
      alt: 'Young green crop seedlings in soil',
    },
    {
      title: 'Climate Risk',
      subtitle: '48h & 7-day weather alerts',
      Icon: CloudSun,
      to: '/sih/climate-risk',
      bg: '#E9F0E7',
      iconColor: '#15372F',
      image: '/assets/images/unsplash/climate-weather-field.jpg',
      alt: 'Crop field under open sky',
    },
  ];

  const farmAndSupportActions: HomeAction[] = [
    {
      title: 'Field Mapping',
      subtitle: 'GPS & satellite plot registration',
      Icon: Sprout,
      to: '/sih/field-mapping',
      bg: '#E9F0E7',
      iconColor: '#286B4B',
      image: '/assets/images/unsplash/field-mapping-aerial.jpg',
      alt: 'Aerial view of cultivated farmland',
    },
    {
      title: 'Crop Insurance',
      subtitle: 'Risk cover & claim status',
      Icon: ShieldCheck,
      to: '/sih/crop-insurance',
      bg: '#EAF2FA',
      iconColor: '#2F5D8C',
      image: '/assets/images/unsplash/crop-insurance.jpg',
      alt: 'Healthy golden harvest field',
    },
    {
      title: 'Group Selling',
      subtitle: 'Pool harvest with nearby farmers',
      Icon: Users,
      to: '/sih/smart-mandi?tab=sell',
      bg: '#EEF5D9',
      iconColor: '#286B4B',
    },
    {
      title: 'Sahayak Help',
      subtitle: 'AI assistant & helpline',
      Icon: MessageSquare,
      to: '/sih/sahayak',
      bg: '#FFF3D6',
      iconColor: '#9E6314',
    },
  ];

  return (
    <div className="bf-mobile-shell" style={{ paddingBottom: '88px' }}>
      {/* Compact Header */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '14px 16px 10px',
          backgroundColor: 'var(--bf-cream-50, #F7F6F0)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <img
            src="/icons/icon-96.png"
            alt="BharatFarm"
            style={{ width: '34px', height: '34px', borderRadius: '10px', objectFit: 'contain' }}
          />
          <span
            style={{
              fontSize: '18px',
              fontWeight: 800,
              color: 'var(--bf-forest-950, #15372F)',
              letterSpacing: '-0.02em',
            }}
          >
            BharatFarm
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <select
            aria-label="Language"
            value={language}
            onChange={(e) => setLanguage(e.target.value as 'en' | 'hi' | 'bn')}
            style={{
              height: '40px',
              padding: '0 8px',
              borderRadius: '10px',
              border: '1px solid var(--bf-border, #E1E8E0)',
              backgroundColor: 'var(--bf-white, #FFFFFF)',
              color: 'var(--bf-ink, #1C2923)',
              fontSize: '13px',
              fontWeight: 700,
            }}
          >
            <option value="en">EN</option>
            <option value="hi">HI</option>
            <option value="bn">BN</option>
          </select>

          <button
            type="button"
            aria-label="Notifications"
            onClick={() => setShowNotifDrawer(true)}
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              border: '1px solid var(--bf-border, #E1E8E0)',
              backgroundColor: 'var(--bf-white, #FFFFFF)',
              color: 'var(--bf-forest-950, #15372F)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <Bell size={20} />
          </button>

          <button
            type="button"
            aria-label="Profile"
            onClick={() => navigate('/profile')}
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              border: '1px solid var(--bf-border, #E1E8E0)',
              backgroundColor: 'var(--bf-sage-100, #E9F0E7)',
              color: 'var(--bf-forest-950, #15372F)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <User size={20} />
          </button>
        </div>
      </header>

      <main style={{ padding: '8px 16px 24px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
        {/* Hero Greeting + Weather Snapshot */}
        <section
          style={{
            position: 'relative',
            borderRadius: '24px',
            overflow: 'hidden',
            minHeight: '172px',
            backgroundColor: 'var(--bf-forest-950, #15372F)',
            color: '#FFFFFF',
            padding: '20px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxShadow: 'var(--bf-shadow-elevated)',
          }}
        >
          <img
            src="/assets/images/unsplash/home-farmer-hero.jpg"
            alt="Green agricultural farmland at sunrise"
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              opacity: 0.42,
            }}
          />
          <div
            style={{
              position: 'relative',
              zIndex: 1,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              gap: '12px',
            }}
          >
            <div>
              <p style={{ margin: 0, fontSize: '14px', color: '#EEF5D9', fontWeight: 600 }}>
                {farmerName ? 'Welcome back,' : 'Welcome to BharatFarm'}
              </p>
              <h1 style={{ margin: '2px 0 0', fontSize: '24px', fontWeight: 800, lineHeight: 1.2 }}>
                {farmerName || 'Your Farming Partner'}
              </h1>
            </div>

            <button
              type="button"
              onClick={() => navigate('/sih/field-mapping')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '6px 10px',
                borderRadius: '999px',
                backgroundColor: 'rgba(255,255,255,0.18)',
                color: '#FFFFFF',
                border: '1px solid rgba(255,255,255,0.28)',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <MapPin size={14} />
              <span>{locationLabel}</span>
            </button>
          </div>

          <div
            onClick={() => navigate('/sih/climate-risk')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && navigate('/sih/climate-risk')}
            style={{
              position: 'relative',
              zIndex: 1,
              marginTop: '16px',
              padding: '10px 14px',
              borderRadius: '14px',
              backgroundColor: 'rgba(21, 55, 47, 0.82)',
              border: '1px solid rgba(255,255,255,0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: 'pointer',
            }}
          >
            {weatherLoading ? (
              <span style={{ fontSize: '14px', color: '#E9F0E7' }}>Loading local weather...</span>
            ) : weatherTemp !== null ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <CloudSun size={20} color="#B9D96A" />
                  <span style={{ fontSize: '15px', fontWeight: 700 }}>
                    {weatherTemp}°C · {weatherCondition}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: '#EEF5D9' }}>
                  <Droplets size={14} />
                  <span>{rainProbability ?? 0}% rain</span>
                </div>
              </>
            ) : (
              <span style={{ fontSize: '14px', color: '#E9F0E7' }}>Tap to view 48h &amp; 7-day weather risk</span>
            )}
          </div>
        </section>

        {/* Farm registration is the first action after the welcome area. */}
        <section aria-labelledby="farm-registration-title" style={{ overflow: 'hidden', borderRadius: 20, border: '1px solid #D6E2D6', background: '#fff', boxShadow: '0 8px 24px rgba(21,55,47,.07)' }}>
          <div style={{ minHeight: 94, padding: '16px', background: 'linear-gradient(90deg,rgba(16,55,37,.85),rgba(16,55,37,.28)), url(/assets/images/unsplash/field-mapping-aerial.jpg) center/cover', color: '#fff' }}>
            <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.09em', textTransform: 'uppercase', color: '#D8E9C5' }}>Your farm profile</div>
            <h2 id="farm-registration-title" style={{ margin: '4px 0 0', fontSize: 20, lineHeight: 1.2, fontWeight: 800 }}>{registeredFarms.length ? `${registeredFarms.length} registered farm${registeredFarms.length === 1 ? '' : 's'}` : 'Register your farm'}</h2>
          </div>
          <div style={{ padding: '14px 16px 16px' }}>
            {farmsLoading ? <p aria-live="polite" style={{ margin: '0 0 12px', color: '#5C6B63', fontSize: 13 }}>Checking your farm records…</p> : farmsUnavailable ? <p role="alert" style={{ margin: '0 0 12px', color: '#8A3B2F', fontSize: 13 }}>Farm records could not be loaded. Try again when your connection is available.</p> : registeredFarms.length ? <p style={{ margin: '0 0 12px', color: '#52665B', fontSize: 13 }}>{registeredFarms[0].farm_name} · {[registeredFarms[0].district, registeredFarms[0].state].filter(Boolean).join(', ') || 'Location not added'} · {registeredFarms[0].area_acres || 'Area not added'} acres</p> : <p style={{ margin: '0 0 12px', color: '#52665B', fontSize: 13 }}>Add your farm details once to get location-based crop risk insights and field services.</p>}
            <div style={{ display: 'flex', gap: 9 }}>
              <button type="button" onClick={() => navigate('/sih/farmer-registration')} style={{ flex: 1, minHeight: 46, border: 0, borderRadius: 12, background: '#17613B', color: '#fff', fontWeight: 750, fontSize: 14 }}>{registeredFarms.length ? 'Add another farm' : 'Register your farm'}</button>
              {!!registeredFarms.length && <button type="button" onClick={() => navigate('/sih/field-mapping')} style={{ minHeight: 46, padding: '0 14px', border: '1px solid #D6E2D6', borderRadius: 12, background: '#fff', color: '#244A34', fontWeight: 700, fontSize: 13 }}>View farms</button>}
              {farmsUnavailable && <button type="button" onClick={() => window.location.reload()} style={{ minHeight: 46, padding: '0 14px', border: '1px solid #D6E2D6', borderRadius: 12, background: '#fff', color: '#244A34', fontWeight: 700 }}>Retry</button>}
            </div>
          </div>
        </section>

        {/* Primary Markets, Transport & Planning */}
        <section aria-label="Markets and Planning">
          <h2 style={{ margin: '0 0 10px', fontSize: '16px', fontWeight: 800, color: 'var(--bf-forest-950, #15372F)' }}>
            Markets &amp; Planning
          </h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: '12px',
            }}
          >
            {primaryActions.map(({ title, subtitle, Icon, to, bg, iconColor, image, alt }) => (
              <button
                key={to}
                type="button"
                onClick={() => navigate(to)}
                className="bf-mobile-card"
                style={{
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  padding: '12px',
                  justifyContent: 'space-between',
                  overflow: 'hidden',
                }}
              >
                {image ? (
                  <img
                    src={image}
                    alt={alt || title}
                    loading="lazy"
                    decoding="async"
                    style={{
                      width: '100%',
                      height: '72px',
                      objectFit: 'cover',
                      borderRadius: '12px',
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: '14px',
                      backgroundColor: bg,
                      color: iconColor,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon size={22} />
                  </div>
                )}
                <div>
                  <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--bf-ink, #1C2923)', lineHeight: 1.25 }}>
                    {title}
                  </div>
                  <div style={{ fontSize: '13px', color: 'var(--bf-muted, #5C6B63)', marginTop: '3px', lineHeight: 1.3 }}>
                    {subtitle}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Farm, Insurance & Support */}
        <section aria-label="Farm and Support">
          <h2 style={{ margin: '0 0 10px', fontSize: '16px', fontWeight: 800, color: 'var(--bf-forest-950, #15372F)' }}>
            Farm &amp; Support
          </h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: '12px',
            }}
          >
            {farmAndSupportActions.map(({ title, subtitle, Icon, to, bg, iconColor, image, alt }) => (
              <button
                key={to}
                type="button"
                onClick={() => navigate(to)}
                className="bf-mobile-card"
                style={{
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  padding: '12px',
                  justifyContent: 'space-between',
                  overflow: 'hidden',
                }}
              >
                {image ? (
                  <img
                    src={image}
                    alt={alt || title}
                    style={{
                      width: '100%',
                      height: '68px',
                      objectFit: 'cover',
                      borderRadius: '12px',
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: '42px',
                      height: '42px',
                      borderRadius: '12px',
                      backgroundColor: bg,
                      color: iconColor,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon size={20} />
                  </div>
                )}
                <div>
                  <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--bf-ink, #1C2923)', lineHeight: 1.25 }}>
                    {title}
                  </div>
                  <div style={{ fontSize: '13px', color: 'var(--bf-muted, #5C6B63)', marginTop: '3px', lineHeight: 1.3 }}>
                    {subtitle}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Farmer Essentials Hub Entry */}
        <button
          type="button"
          onClick={() => navigate('/farmer-essentials')}
          className="bf-mobile-card"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '14px',
            cursor: 'pointer',
            textAlign: 'left',
            backgroundColor: '#FFFDF7',
            borderColor: '#E5DEC9',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <img
              src="/assets/images/unsplash/farmer-essentials-seeds.jpg"
              alt="Seeds and farming essentials"
              style={{
                width: '56px',
                height: '56px',
                borderRadius: '14px',
                objectFit: 'cover',
                flexShrink: 0,
              }}
            />
            <div>
              <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--bf-ink, #1C2923)' }}>
                {tr('mobileHome.farmerEssentials', 'Farmer Essentials')}
              </div>
              <div style={{ fontSize: '13px', color: 'var(--bf-muted, #5C6B63)', marginTop: '2px' }}>
                {tr('mobileHome.farmerEssentialsSub', 'Seeds, Leaf Scanner, Schemes, Calculator & More')}
              </div>
            </div>
          </div>
          <ChevronRight size={20} color="#5C6B63" />
        </button>
      </main>

      {/* Notification Drawer */}
      {showNotifDrawer && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Notifications"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(21, 55, 47, 0.45)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'flex-end',
          }}
          onClick={() => setShowNotifDrawer(false)}
        >
          <div
            style={{
              width: '100%',
              backgroundColor: 'var(--bf-white, #FFFFFF)',
              borderTopLeftRadius: '24px',
              borderTopRightRadius: '24px',
              padding: '20px 16px 28px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: 'var(--bf-forest-950, #15372F)' }}>
                Farm &amp; Pool Alerts
              </h2>
              <button
                type="button"
                aria-label="Close notifications"
                onClick={() => setShowNotifDrawer(false)}
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '10px',
                  border: '1px solid var(--bf-border, #E1E8E0)',
                  backgroundColor: 'var(--bf-cream-50, #F7F6F0)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ margin: 0, fontSize: '15px', color: 'var(--bf-muted, #5C6B63)', lineHeight: 1.45 }}>
              Get notified when a transporter accepts your booking or when a nearby transport pool opens for your crop.
            </p>

            {!pushSubscription ? (
              <button type="button" onClick={handleEnableNotifications} className="bf-mobile-btn-primary">
                Enable Farm Alerts
              </button>
            ) : (
              <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--bf-green-700, #286B4B)' }}>
                Push alerts are active on this device.
              </div>
            )}

            {notifStatus && (
              <p style={{ margin: 0, fontSize: '14px', color: 'var(--bf-ink, #1C2923)' }}>{notifStatus}</p>
            )}
          </div>
        </div>
      )}

      <MobileBottomNav />
    </div>
  );
};
