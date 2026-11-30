import pandas as pd
import io
import json
import logging


def process_dataset(csv_bytes):
    logging.info("Starting data cleaning and calculations")

    # Load CSV
    df = pd.read_csv(io.BytesIO(csv_bytes))

    # Clean missing values
    numeric_cols = ["Protein(g)", "Carbs(g)", "Fat(g)"]

    for col in numeric_cols:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    df[numeric_cols] = df[numeric_cols].fillna(
        df[numeric_cols].mean()
    ).fillna(0)

    # Remove duplicate records
    df = df.drop_duplicates()

    # Calculate average macronutrients
    avg_macros = (
        df.groupby("Diet_type")[numeric_cols]
        .mean()
        .round(2)
        .reset_index()
    )

    # Calculate top 5 protein-rich recipes per diet
    top_protein = (
        df.sort_values("Protein(g)", ascending=False)
        .groupby("Diet_type")
        .head(5)
    )

    # Prepare visualization results
    results = {
        "average_macros": avg_macros.to_dict(orient="records"),
        "top_protein_recipes": top_protein[
            ["Diet_type", "Recipe_name", "Protein(g)"]
        ].to_dict(orient="records"),
        "total_recipes": len(df)
    }

    logging.info("Data cleaning and calculations completed")

    return df.to_csv(index=False), json.dumps(results)
