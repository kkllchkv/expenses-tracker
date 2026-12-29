import { useQuery } from "@tanstack/react-query";
import { categoryName, listCategories, type CategoryId } from "../../core/src/index.ts";
import { api } from "./api.ts";

const COLORS: Record<CategoryId, string> = {
  delivery: "#4c8dff", subscriptions: "#a78bfa", gifts: "#f472b6", health: "#f87171", home: "#a3e635",
  transport: "#6366f1", drinks: "#22d3ee", groceries: "#2dd4bf", entertainment: "#f5a524",
  "eating-out": "#fde047", other: "#8b8f97",
};
const OWN_COLORS = ["#fb923c", "#34d399", "#c084fc", "#38bdf8", "#facc15", "#fb7185", "#818cf8", "#4ade80"];

const colorOf = (id: string) =>
  COLORS[id as CategoryId] ?? OWN_COLORS[Number(id.replace(/\D/g, "")) % OWN_COLORS.length];

// Every category a person can choose, own ones first. The built in ones are there while the list loads.
export function useCategories() {
  const { data, error } = useQuery({ queryKey: ["categories"], queryFn: api.categories });
  const items = data?.items ?? listCategories([]);
  return { items, error, colorOf, nameOf: (id: string) => categoryName(id, "en", items) };
}
