import React, { useEffect, useState } from 'react';
import { FarmerPoolingService, TransportPoolDto } from '../farmerPooling.service';

export const SharedPoolsPage: React.FC = () => {
  const [pools, setPools] = useState<TransportPoolDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadPools = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await FarmerPoolingService.getPools();
      setPools(data);
    } catch (err: any) {
      setError(err?.message || 'Failed to load shared transport pools.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPools();
  }, []);

  const handleJoin = async (poolId: string) => {
    setError(null);
    setSuccess(null);
    try {
      await FarmerPoolingService.joinPool(poolId, 2);
      setSuccess('Joined shared transport pool.');
      await loadPools();
    } catch (err: any) {
      setError(err?.message || 'Could not join pool.');
    }
  };

  const handleLeave = async (poolId: string) => {
    setError(null);
    setSuccess(null);
    try {
      await FarmerPoolingService.leavePool(poolId);
      setSuccess('Left shared transport pool.');
      await loadPools();
    } catch (err: any) {
      setError(err?.message || 'Could not leave pool.');
    }
  };

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Discover Shared Transport Pools</h1>
        <p className="text-sm text-slate-600">
          Join compatible farmer pools to share transport costs. Distance estimates use straight-line geographic approximation.
        </p>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">{error}</div>}
      {success && <div className="p-3 rounded-lg bg-emerald-50 text-emerald-700 text-sm border border-emerald-200">{success}</div>}

      {loading ? (
        <div className="p-8 text-center text-slate-500">Loading available pools...</div>
      ) : pools.length === 0 ? (
        <div className="p-8 text-center bg-slate-50 rounded-xl border border-slate-200 text-slate-600">
          No active transport pools found right now.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {pools.map((pool) => {
            const id = pool.pool_id || pool.id || '';
            return (
              <div key={id} className="p-4 bg-white rounded-xl border border-slate-200 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-slate-900">{pool.commodity} Pool</h2>
                  <span className="text-xs px-2 py-1 rounded-full bg-emerald-50 text-emerald-700 font-medium">
                    {pool.pool_status || 'OPEN'}
                  </span>
                </div>
                <p className="text-sm text-slate-600">
                  Available Capacity: <strong>{pool.available_capacity ?? 0} qtl</strong> / {pool.total_required_capacity ?? 0} qtl
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleJoin(id)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700"
                  >
                    Join Pool
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLeave(id)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"
                  >
                    Leave Pool
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
