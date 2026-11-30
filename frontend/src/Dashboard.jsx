
import { useEffect, useState, useCallback } from "react";
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer
} from "recharts";
import {
  RefreshCw, Activity, Database, AlertCircle,
  Search, ChevronLeft, ChevronRight
} from "lucide-react";
import "./App.css";

const API_URL = "http://localhost:7071/api/analyze";
const RECIPES_URL = "http://localhost:7071/api/recipes";

const COLORS = ["#2d6a4f", "#74a892", "#e9b872"];

export default function Dashboard({ token, onLogout }) {
  const [data, setData] = useState(null);
  const [selectedDiet, setSelectedDiet] = useState("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [executionTime, setExecutionTime] = useState(null);

  // Recipe explorer states
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [recipes, setRecipes] = useState([]);
  const [totalPages, setTotalPages] = useState(0);
  const [totalRecipes, setTotalRecipes] = useState(0);
  const [recipeLoading, setRecipeLoading] = useState(true);
  const [recipeError, setRecipeError] = useState("");

  // Fetch cached nutritional calculations
  const fetchData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const start = performance.now();

      const response = await fetch(API_URL, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store"
      });

      if (response.status === 401) {
        onLogout?.();
        throw new Error("Session expired. Please sign in again.");
      }

      if (!response.ok) {
        throw new Error(`API returned status ${response.status}`);
      }

      const json = await response.json();

      if (!Array.isArray(json.average_macros)) {
        throw new Error("Unexpected API response format");
      }

      setExecutionTime(Math.round(performance.now() - start));
      setData(json);
      setPage(1);

    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token, onLogout]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Fetch filtered and paginated recipes
  useEffect(() => {
    const controller = new AbortController();

    setRecipeLoading(true);
    setRecipeError("");

    const fetchRecipes = async () => {
      try {
        const params = new URLSearchParams({
          search,
          diet: selectedDiet,
          page: String(page)
        });

        const response = await fetch(
          `${RECIPES_URL}?${params}`,
          {
            signal: controller.signal,
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store"
          }
        );

        if (response.status === 401) {
          onLogout?.();
          throw new Error("Session expired. Please sign in again.");
        }

        if (!response.ok) {
          throw new Error("Unable to load recipes");
        }

        const result = await response.json();

        if (controller.signal.aborted) return;

        setRecipes(result.recipes);
        setTotalPages(result.total_pages);
        setTotalRecipes(result.total);

      } catch (err) {
        if (err.name !== "AbortError") {
          setRecipeError(err.message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setRecipeLoading(false);
        }
      }
    };

    // Wait briefly before searching
    const timer = setTimeout(fetchRecipes, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search, selectedDiet, page, data, token, onLogout]);

  // Diet filtering
  const macros = data?.average_macros ?? [];

  const filtered = selectedDiet === "All"
    ? macros
    : macros.filter(
        item => item.Diet_type === selectedDiet
      );

  const selected = selectedDiet === "All"
    ? null
    : macros.find(
        item => item.Diet_type === selectedDiet
      );

  const pieSource = selected ?? {
    "Protein(g)": macros.reduce(
      (sum, d) => sum + d["Protein(g)"], 0
    ) / (macros.length || 1),

    "Carbs(g)": macros.reduce(
      (sum, d) => sum + d["Carbs(g)"], 0
    ) / (macros.length || 1),

    "Fat(g)": macros.reduce(
      (sum, d) => sum + d["Fat(g)"], 0
    ) / (macros.length || 1)
  };

  const pieData = [
    {
      name: "Protein",
      value: Number(pieSource["Protein(g)"].toFixed(2))
    },
    {
      name: "Carbs",
      value: Number(pieSource["Carbs(g)"].toFixed(2))
    },
    {
      name: "Fat",
      value: Number(pieSource["Fat(g)"].toFixed(2))
    }
  ];

  const chartData = filtered.map(item => ({
    diet: item.Diet_type,
    Protein: item["Protein(g)"],
    Carbs: item["Carbs(g)"],
    Fat: item["Fat(g)"]
  }));

  const topRecipes = (
    data?.top_protein_recipes ?? []
  )
    .filter(recipe =>
      selectedDiet === "All" ||
      recipe.Diet_type === selectedDiet
    )
    .sort(
      (a, b) => b["Protein(g)"] - a["Protein(g)"]
    )
    .slice(0, 5);

  return (
    <div className="dashboard">

      {/* Dashboard header */}
      <header className="header">
        <div>
          <span className="eyebrow">
            CLOUD-NATIVE ANALYTICS
          </span>

          <h1>Nutrition Dashboard</h1>

          <p>
            Explore nutritional patterns across different diets.
          </p>
        </div>

        <button
          onClick={fetchData}
          disabled={loading}
          className="refresh"
        >
          <RefreshCw size={17} />
          {loading ? "Refreshing..." : "Refresh Data"}
        </button>
      </header>

      {/* Diet filter */}
      <div className="toolbar">
        <label htmlFor="diet">Filter by diet</label>

        <select
          id="diet"
          value={selectedDiet}
          onChange={e => {
            setSelectedDiet(e.target.value);
            setPage(1);
          }}
        >
          <option value="All">All Diets</option>

          {macros.map(d => (
            <option
              key={d.Diet_type}
              value={d.Diet_type}
            >
              {d.Diet_type}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="error">
          <AlertCircle size={18} />
          Failed to load data: {error}
        </div>
      )}

      {loading && !data && (
        <p>Loading nutritional data...</p>
      )}

      {data && (
        <>
          {/* Statistics */}
          <section className="stats">

            <div className="stat-card">
              <Database size={22} />
              <span>Total Recipes</span>
              <strong>
                {data.total_recipes?.toLocaleString()}
              </strong>
            </div>

            <div className="stat-card">
              <Activity size={22} />
              <span>Diet Categories</span>
              <strong>{macros.length}</strong>
            </div>

            <div className="stat-card">
              <RefreshCw size={22} />
              <span>API Response Time</span>
              <strong>
                {executionTime !== null
                  ? `${executionTime} ms`
                  : "—"}
              </strong>
            </div>

          </section>

          {/* Nutritional charts */}
          <section className="charts">

            <div className="chart-card">
              <h2>Average Macronutrients by Diet</h2>
              <p>Average grams per recipe</p>

              <div className="chart-area">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="diet" />
                    <YAxis />
                    <Tooltip />
                    <Legend />

                    <Bar dataKey="Protein" fill="#2d6a4f" />
                    <Bar dataKey="Carbs" fill="#74a892" />
                    <Bar dataKey="Fat" fill="#e9b872" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="chart-card">
              <h2>Macronutrient Distribution</h2>

              <p>
                {selectedDiet === "All"
                  ? "Average across diet categories"
                  : selectedDiet}
              </p>

              <div className="chart-area">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={105}
                      label
                    >
                      {pieData.map((entry, index) => (
                        <Cell
                          key={entry.name}
                          fill={COLORS[index]}
                        />
                      ))}
                    </Pie>

                    <Tooltip
                      formatter={value =>
                        `${Number(value).toFixed(2)} g`
                      }
                    />

                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="chart-card wide">
              <h2>Macronutrient Comparison</h2>

              <p>
                Comparing nutritional averages across diet
                categories (not a time series)
              </p>

              <div className="chart-area">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="diet" />
                    <YAxis />
                    <Tooltip />
                    <Legend />

                    <Line
                      type="monotone"
                      dataKey="Protein"
                      stroke="#2d6a4f"
                      strokeWidth={3}
                    />

                    <Line
                      type="monotone"
                      dataKey="Carbs"
                      stroke="#74a892"
                      strokeWidth={3}
                    />

                    <Line
                      type="monotone"
                      dataKey="Fat"
                      stroke="#e9b872"
                      strokeWidth={3}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

          </section>

          {/* High protein recipes */}
          <section className="chart-card recipes">
            <h2>Top 5 High-Protein Recipes</h2>

            <div className="recipe-list">
              {topRecipes.map((recipe, index) => (
                <div className="recipe-row" key={index}>
                  <span>{recipe.Recipe_name}</span>

                  <strong>
                    {Number(recipe["Protein(g)"]).toFixed(1)} g
                  </strong>
                </div>
              ))}
            </div>

            <p className="note">
              Highest-protein recipes for the selected diet filter.
            </p>
          </section>

          {/* Recipe search and pagination */}
          <section className="chart-card recipe-explorer">

            <div className="explorer-heading">
              <div>
                <span className="eyebrow">RECIPE DATABASE</span>
                <h2>Explore Recipes</h2>
                <p>
                  Search and browse our nutritional dataset.
                </p>
              </div>

              <span className="diet-indicator">
                {selectedDiet === "All"
                  ? "All Diets"
                  : selectedDiet}
              </span>
            </div>

            <div className="search-container">
              <Search size={19} />

              <input
                className="recipe-search"
                type="search"
                aria-label="Search recipes"
                placeholder="Search by recipe name or cuisine..."
                value={search}
                onChange={e => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <p className="result-count" aria-live="polite">
              {recipeLoading
                ? "Searching recipes..."
                : `${totalRecipes.toLocaleString()} matching recipes`}
            </p>

            {recipeError && (
              <div className="error">
                <AlertCircle size={18} />
                {recipeError}
              </div>
            )}

            {recipeLoading ? (
              <div className="empty-state">
                Loading recipes...
              </div>
            ) : !recipeError && recipes.length === 0 ? (
              <div className="empty-state">
                <Search size={28} />
                <h3>No recipes found</h3>
                <p>Try a different keyword or diet.</p>

                <button
                  className="clear-search"
                  onClick={() => {
                    setSearch("");
                    setSelectedDiet("All");
                    setPage(1);
                  }}
                >
                  Clear filters
                </button>
              </div>
            ) : !recipeError && (
              <div className="recipe-table-wrapper">
                <table className="recipe-table">
                  <thead>
                    <tr>
                      <th>Recipe</th>
                      <th>Diet</th>
                      <th>Cuisine</th>
                      <th>Protein</th>
                      <th>Carbs</th>
                      <th>Fat</th>
                    </tr>
                  </thead>

                  <tbody>
                    {recipes.map((recipe, index) => (
                      <tr key={`${page}-${index}`}>
                        <td>{recipe.Recipe_name}</td>

                        <td>
                          <span className="diet-tag">
                            {recipe.Diet_type}
                          </span>
                        </td>

                        <td>{recipe.Cuisine_type}</td>

                        <td>
                          {Number(recipe["Protein(g)"]).toFixed(1)} g
                        </td>

                        <td>
                          {Number(recipe["Carbs(g)"]).toFixed(1)} g
                        </td>

                        <td>
                          {Number(recipe["Fat(g)"]).toFixed(1)} g
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination controls */}
            {!recipeError && totalPages > 0 && (
              <div className="pagination">

                <button
                  disabled={page <= 1 || recipeLoading}
                  onClick={() => setPage(p => p - 1)}
                >
                  <ChevronLeft size={17} />
                  Previous
                </button>

                <span>
                  Page <strong>{page}</strong> of {totalPages}
                </span>

                <button
                  disabled={page >= totalPages || recipeLoading}
                  onClick={() => setPage(p => p + 1)}
                >
                  Next
                  <ChevronRight size={17} />
                </button>

              </div>
            )}

          </section>

          <footer className="dashboard-footer">
            Cloud-Native Nutrition Analytics · Phase 3
          </footer>
        </>
      )}
    </div>
  );
}
