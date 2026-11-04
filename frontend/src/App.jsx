
import { useEffect, useState, useCallback } from "react";
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer
} from "recharts";
import { RefreshCw, Activity, Database, AlertCircle } from "lucide-react";
import "./App.css";

const API_URL =
  "https://diet-analysis-func26-bzbefbevdhaqh7cy.westus3-01.azurewebsites.net/api/analyze";

const COLORS = ["#2d6a4f", "#74a892", "#e9b872"];

export default function App() {
  const [data, setData] = useState(null);
  const [selectedDiet, setSelectedDiet] = useState("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(API_URL, { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`API returned status ${response.status}`);
      }
      const json = await response.json();
      if (!Array.isArray(json.average_macros)) {
        throw new Error("Unexpected API response format");
      }
      setData(json);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const macros = data?.average_macros ?? [];
  const filtered = selectedDiet === "All"
    ? macros
    : macros.filter(item => item.Diet_type === selectedDiet);

  const selected = selectedDiet === "All"
    ? null
    : macros.find(item => item.Diet_type === selectedDiet);

  const pieSource = selected ?? {
    "Protein(g)": macros.reduce((sum, d) => sum + d["Protein(g)"], 0) / (macros.length || 1),
    "Carbs(g)": macros.reduce((sum, d) => sum + d["Carbs(g)"], 0) / (macros.length || 1),
    "Fat(g)": macros.reduce((sum, d) => sum + d["Fat(g)"], 0) / (macros.length || 1)
  };

  const pieData = [
    { name: "Protein", value: pieSource["Protein(g)"] },
    { name: "Carbs", value: pieSource["Carbs(g)"] },
    { name: "Fat", value: pieSource["Fat(g)"] }
  ];

  const chartData = filtered.map(item => ({
    diet: item.Diet_type,
    Protein: item["Protein(g)"],
    Carbs: item["Carbs(g)"],
    Fat: item["Fat(g)"]
  }));

  return (
    <div className="dashboard">
      <header className="header">
        <div>
          <span className="eyebrow">CLOUD-NATIVE ANALYTICS</span>
          <h1>Nutrition Dashboard</h1>
          <p>Explore nutritional patterns across different diets.</p>
        </div>
        <button onClick={fetchData} disabled={loading} className="refresh">
          <RefreshCw size={17} />
          {loading ? "Refreshing..." : "Refresh Data"}
        </button>
      </header>

      <div className="toolbar">
        <label htmlFor="diet">Filter by diet</label>
        <select id="diet" value={selectedDiet}
          onChange={e => setSelectedDiet(e.target.value)}>
          <option value="All">All Diets</option>
          {macros.map(d => (
            <option key={d.Diet_type} value={d.Diet_type}>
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

      {loading && !data && <p>Loading nutritional data...</p>}

      {data && (
        <>
          <section className="stats">
            <div className="stat-card">
              <Database size={22} />
              <span>Total Recipes</span>
              <strong>{data.total_recipes?.toLocaleString()}</strong>
            </div>
            <div className="stat-card">
              <Activity size={22} />
              <span>Diet Categories</span>
              <strong>{macros.length}</strong>
            </div>
            <div className="stat-card">
              <RefreshCw size={22} />
              <span>API Execution</span>
              <strong>{data.execution_time_ms} ms</strong>
            </div>
          </section>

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
              <p>{selectedDiet === "All" ? "Average across diet categories" : selectedDiet}</p>
              <div className="chart-area">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pieData} dataKey="value" nameKey="name"
                      cx="50%" cy="50%" outerRadius={105} label>
                      {pieData.map((entry, index) => (
                        <Cell key={entry.name} fill={COLORS[index]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={value => `${Number(value).toFixed(2)} g`} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="chart-card wide">
              <h2>Macronutrient Comparison</h2>
              <p>Comparing nutritional averages across diet categories (not a time series)</p>
              <div className="chart-area">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="diet" />
                    <YAxis />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="Protein" stroke="#2d6a4f" strokeWidth={3} />
                    <Line type="monotone" dataKey="Carbs" stroke="#74a892" strokeWidth={3} />
                    <Line type="monotone" dataKey="Fat" stroke="#e9b872" strokeWidth={3} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          <section className="chart-card recipes">
            <h2>Top 5 High-Protein Recipes</h2>
            <div className="recipe-list">
              {data.top_protein_recipes?.filter(
                recipe => selectedDiet === "All" || recipe.Diet_type === selectedDiet
              ).map((recipe, index) => (
                <div className="recipe-row" key={index}>
                  <span>{recipe.Recipe_name}</span>
                  <strong>{recipe["Protein(g)"]} g</strong>
                </div>
              ))}
            </div>
            <p className="note">The recipe list shows the top five overall, filtered by selected diet.</p>
          </section>
        </>
      )}
    </div>
  );
}
