"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { LoaderCircle, Search, X } from "lucide-react";
import { RestaurantPreviewCard } from "@/components/shared/restaurant-preview-card";
import { Button } from "@/components/ui/button";
import { KNOWN_CITIES, type Diet, type RestaurantDiscoveryItem } from "@/types/domain";

interface SearchResult {
  restaurants: RestaurantDiscoveryItem[];
  pagination: { total: number; page: number; totalPages: number };
}

interface SearchPanelProps {
  initialCity?: string;
  initialSearch?: string;
}

export function DiscoverSearchPanel({
  initialCity = "",
  initialSearch = "",
}: SearchPanelProps) {
  const [search, setSearch] = useState(initialSearch);
  const [city, setCity] = useState(initialCity);
  const [diet, setDiet] = useState<Diet | "">("");
  const [budget, setBudget] = useState("");
  const [results, setResults] = useState<RestaurantDiscoveryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const runSearch = useCallback(async (params: URLSearchParams, append = false) => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/restaurants?${params.toString()}`, {
        cache: "no-store",
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message =
          typeof payload === "object" &&
          payload !== null &&
          "error" in payload &&
          typeof payload.error === "string"
            ? payload.error
            : "Restaurant search failed. Please try again.";
        throw new Error(message);
      }
      if (
        typeof payload !== "object" ||
        payload === null ||
        !("restaurants" in payload) ||
        !Array.isArray(payload.restaurants) ||
        !("pagination" in payload) ||
        typeof payload.pagination !== "object" ||
        payload.pagination === null ||
        !("total" in payload.pagination) ||
        typeof payload.pagination.total !== "number" ||
        !("page" in payload.pagination) ||
        typeof payload.pagination.page !== "number" ||
        !("totalPages" in payload.pagination) ||
        typeof payload.pagination.totalPages !== "number"
      ) {
        throw new Error("Restaurant search returned an unexpected response.");
      }
      const data = payload as SearchResult;
      setResults((current) => append ? [...current, ...data.restaurants] : data.restaurants);
      setTotal(data.pagination.total);
      setPage(data.pagination.page);
      setTotalPages(data.pagination.totalPages);
    } catch (searchError) {
      setError(
        searchError instanceof Error
          ? searchError.message
          : "Restaurant search failed. Please try again."
      );
      setResults([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams({ page: "1", limit: "24" });
    if (initialCity) params.set("city", initialCity);
    if (initialSearch) params.set("search", initialSearch);
    void runSearch(params);
  }, [initialCity, initialSearch, runSearch]);

  function runCurrentSearch() {
    const params = new URLSearchParams({ page: "1", limit: "24" });
    if (search.trim()) params.set("search", search.trim());
    if (city) params.set("city", city);
    if (diet) params.set("diet", diet);
    if (budget.trim()) params.set("maxPrice", budget.trim());
    void runSearch(params);
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    runCurrentSearch();
  }

  function clearFilters() {
    setSearch("");
    setCity("");
    setDiet("");
    setBudget("");
    void runSearch(new URLSearchParams({ page: "1", limit: "24" }));
  }

  function loadMore() {
    const params = new URLSearchParams({ page: String(page + 1), limit: "24" });
    if (search.trim()) params.set("search", search.trim());
    if (city) params.set("city", city);
    if (diet) params.set("diet", diet);
    if (budget.trim()) params.set("maxPrice", budget.trim());
    void runSearch(params, true);
  }

  return (
    <section className="space-y-6">
      <form
        onSubmit={submitSearch}
        className="grid gap-3 rounded-2xl border border-brand-border bg-brand-surface p-4 shadow-soft sm:grid-cols-2 lg:grid-cols-[minmax(220px,2fr)_1fr_1fr_1fr_auto_auto]"
      >
        <label className="relative sm:col-span-2 lg:col-span-1">
          <span className="sr-only">Search restaurants, cuisines or dishes</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search restaurants, cuisines or dishes..."
            className="h-11 w-full rounded-xl border border-brand-border bg-white pl-10 pr-3 text-sm text-brand-text outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/15"
          />
        </label>
        <label>
          <span className="sr-only">Filter by city</span>
          <select
            value={city}
            onChange={(event) => setCity(event.target.value)}
            className="h-11 w-full rounded-xl border border-brand-border bg-white px-3 text-sm text-brand-text"
          >
            <option value="">All cities</option>
            {KNOWN_CITIES.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label>
          <span className="sr-only">Dietary preference</span>
          <select
            value={diet}
            onChange={(event) => setDiet(event.target.value as Diet | "")}
            className="h-11 w-full rounded-xl border border-brand-border bg-white px-3 text-sm text-brand-text"
          >
            <option value="">Any diet</option>
            <option value="veg">Vegetarian</option>
            <option value="nonveg">Non-vegetarian</option>
            <option value="jain">Jain</option>
            <option value="eggetarian">Eggetarian</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Maximum dish budget in rupees</span>
          <input
            type="number"
            min="1"
            max="100000"
            value={budget}
            onChange={(event) => setBudget(event.target.value)}
            placeholder="Max dish price ₹"
            className="h-11 w-full rounded-xl border border-brand-border bg-white px-3 text-sm text-brand-text"
          />
        </label>
        <Button type="submit" disabled={loading} className="h-11">
          {loading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          Search
        </Button>
        <Button type="button" variant="outline" onClick={clearFilters} disabled={loading} className="h-11">
          <X className="h-4 w-4" />
          Clear
        </Button>
      </form>

      <div aria-live="polite">
        {loading ? (
          <p className="py-8 text-center text-sm text-brand-muted">Searching restaurants…</p>
        ) : error ? (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
            {error}{" "}
            <button type="button" onClick={runCurrentSearch} className="font-semibold underline">
              Retry
            </button>
          </div>
        ) : results.length ? (
          <>
            <p className="mb-4 text-sm text-brand-muted">Showing {results.length} of {total} restaurants</p>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {results.map((restaurant) => (
                <RestaurantPreviewCard key={restaurant.id} restaurant={restaurant} />
              ))}
            </div>
            {page < totalPages && (
              <div className="mt-6 text-center">
                <Button type="button" variant="outline" onClick={loadMore} disabled={loading}>
                  {loading && <LoaderCircle className="h-4 w-4 animate-spin" />}
                  Load more restaurants
                </Button>
              </div>
            )}
          </>
        ) : (
          <div className="rounded-2xl border border-dashed border-brand-border bg-brand-surface p-8 text-center">
            <p className="font-semibold text-brand-text">No restaurants match these filters.</p>
            <p className="mt-1 text-sm text-brand-muted">Try another dish, cuisine, city or budget.</p>
            <Button type="button" variant="outline" className="mt-4" onClick={clearFilters}>
              Clear filters
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
