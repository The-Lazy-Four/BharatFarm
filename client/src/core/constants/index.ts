/**
 * BharatFarm Feature Images Repository
 * Centralized, high-quality agricultural Unsplash images for feature cards.
 * Designed for Indian farmers: Trustworthy, agrarian, simple, accessible.
 */

export interface FeatureImageItem {
  id: string;
  title: string;
  url: string;
  fallbackUrl: string;
  alt: string;
}

export const FEATURE_IMAGES: Record<string, FeatureImageItem> = {
  krishibot: {
    id: 'krishibot',
    title: 'KrishiBot AI',
    url: '/assets/images/unsplash/field-mapping-aerial.jpg',
    fallbackUrl: '/assets/images/unsplash/home-farmer-hero.jpg',
    alt: 'Farmer with AI smart technology'
  },
  scanner: {
    id: 'scanner',
    title: 'Leaf Scanner',
    url: '/assets/images/unsplash/before-you-sow.jpg',
    fallbackUrl: '/assets/images/unsplash/before-you-sow.jpg',
    alt: 'Close-up crop leaf disease detection'
  },
  marketplace: {
    id: 'marketplace',
    title: 'Mandi Marketplace',
    url: '/assets/images/unsplash/mandi-produce.jpg',
    fallbackUrl: '/assets/images/unsplash/mandi-produce.jpg',
    alt: 'Fresh Indian agricultural produce market'
  },
  weather: {
    id: 'weather',
    title: 'Weather Advisory',
    url: '/assets/images/unsplash/home-farmer-hero.jpg',
    fallbackUrl: '/assets/images/unsplash/climate-weather-field.jpg',
    alt: 'Lush green farmland under sky'
  },
  groupbuying: {
    id: 'groupbuying',
    title: 'Group Buying',
    url: '/assets/images/unsplash/farmer-essentials-seeds.jpg',
    fallbackUrl: '/assets/images/unsplash/farmer-essentials-seeds.jpg',
    alt: 'Farming seeds fertilizer tractor machinery'
  },
  schemes: {
    id: 'schemes',
    title: 'Government Schemes',
    url: '/assets/images/unsplash/crop-insurance.jpg',
    fallbackUrl: '/assets/images/unsplash/crop-insurance.jpg',
    alt: 'Indian government agriculture welfare'
  },
  calculator: {
    id: 'calculator',
    title: 'Farm Calculator',
    url: '/assets/images/unsplash/crop-insurance.jpg',
    fallbackUrl: '/assets/images/unsplash/crop-insurance.jpg',
    alt: 'Farm financial budget calculator'
  },
  roadmap: {
    id: 'roadmap',
    title: 'AI Crop Roadmap',
    url: '/assets/images/unsplash/climate-weather-field.jpg',
    fallbackUrl: '/assets/images/unsplash/home-farmer-hero.jpg',
    alt: 'Crop cultivation journey and field path'
  },
  records: {
    id: 'records',
    title: 'Farm Records',
    url: '/assets/images/unsplash/farmer-essentials-seeds.jpg',
    fallbackUrl: '/assets/images/unsplash/home-farmer-hero.jpg',
    alt: 'Agricultural crop harvesting log'
  },
  loan: {
    id: 'loan',
    title: 'Loan Eligibility',
    url: '/assets/images/unsplash/crop-insurance.jpg',
    fallbackUrl: '/assets/images/unsplash/crop-insurance.jpg',
    alt: 'Kisan credit card and farm finance'
  },
  orders: {
    id: 'orders',
    title: 'Orders & Delivery',
    url: '/assets/images/unsplash/transport-truck.jpg',
    fallbackUrl: '/assets/images/unsplash/farmer-essentials-seeds.jpg',
    alt: 'Agricultural input transport logistics'
  },
  sahayak: {
    id: 'sahayak',
    title: 'Sahayak Assistance',
    url: '/assets/images/unsplash/home-farmer-hero.jpg',
    fallbackUrl: '/assets/images/unsplash/field-mapping-aerial.jpg',
    alt: 'Local agricultural support worker assisting a farmer'
  }
};

/**
 * Utility helper to safely retrieve feature image URL with graceful image fallback
 */
export const getFeatureImage = (key: string): string => {
  const item = FEATURE_IMAGES[key];
  if (!item) return '/assets/images/unsplash/home-farmer-hero.jpg';
  return item.url;
};
