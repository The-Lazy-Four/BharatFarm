import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';

export interface UserLocation {
  latitude: number;
  longitude: number;
  district: string;
  state: string;
  source: 'gps' | 'default';
}

export interface LiveWeather {
  temperatureC: number;
  humidityPercent: number;
  precipitationMm: number;
  windSpeedKmh: number;
  weatherCode: number;
  fetchedAt: string;
}

interface LocationWeatherContextValue {
  location: UserLocation;
  weather: LiveWeather | null;
  loading: boolean;
  refresh: () => Promise<void>;
}

const DEFAULT_LOCATION: UserLocation = {
  latitude: 22.0667,
  longitude: 88.0698,
  district: 'Haldia',
  state: 'West Bengal',
  source: 'default',
};

const LocationWeatherContext = createContext<LocationWeatherContextValue>({
  location: DEFAULT_LOCATION,
  weather: null,
  loading: false,
  refresh: async () => {},
});

async function fetchOpenMeteoWeather(lat: number, lon: number): Promise<LiveWeather | null> {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code&timezone=auto`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const cur = data?.current;
    if (!cur) return null;
    return {
      temperatureC: Number(cur.temperature_2m ?? 0),
      humidityPercent: Number(cur.relative_humidity_2m ?? 0),
      precipitationMm: Number(cur.precipitation ?? 0),
      windSpeedKmh: Number(cur.wind_speed_10m ?? 0),
      weatherCode: Number(cur.weather_code ?? 0),
      fetchedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

async function reverseGeocode(lat: number, lon: number): Promise<{ district: string; state: string }> {
  try {
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&localityLanguage=en`;
    const res = await fetch(url);
    if (!res.ok) return { district: DEFAULT_LOCATION.district, state: DEFAULT_LOCATION.state };
    const data = await res.json();
    const district =
      data.localityInfo?.administrative?.find((a: any) => a.adminLevel === 6)?.name ||
      data.city ||
      data.locality ||
      DEFAULT_LOCATION.district;
    const state = data.principalSubdivision || DEFAULT_LOCATION.state;
    return { district, state };
  } catch {
    return { district: DEFAULT_LOCATION.district, state: DEFAULT_LOCATION.state };
  }
}

export const LocationWeatherProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [location, setLocation] = useState<UserLocation>(DEFAULT_LOCATION);
  const [weather, setWeather] = useState<LiveWeather | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    const resolveCoords = (): Promise<{ lat: number; lon: number; source: 'gps' | 'default' }> =>
      new Promise((resolve) => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
          resolve({ lat: DEFAULT_LOCATION.latitude, lon: DEFAULT_LOCATION.longitude, source: 'default' });
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude, source: 'gps' }),
          () => resolve({ lat: DEFAULT_LOCATION.latitude, lon: DEFAULT_LOCATION.longitude, source: 'default' }),
          { timeout: 6000, maximumAge: 300000 }
        );
      });

    const { lat, lon, source } = await resolveCoords();
    const [geo, liveWeather] = await Promise.all([
      source === 'gps' ? reverseGeocode(lat, lon) : Promise.resolve({ district: DEFAULT_LOCATION.district, state: DEFAULT_LOCATION.state }),
      fetchOpenMeteoWeather(lat, lon),
    ]);

    setLocation({
      latitude: lat,
      longitude: lon,
      district: geo.district,
      state: geo.state,
      source,
    });
    if (liveWeather) setWeather(liveWeather);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <LocationWeatherContext.Provider value={{ location, weather, loading, refresh }}>
      {children}
    </LocationWeatherContext.Provider>
  );
};

export function useLocationWeather(): LocationWeatherContextValue {
  return useContext(LocationWeatherContext);
}
