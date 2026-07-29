import { managerSchema } from "../schemas";

export const demoManagers = managerSchema.array().parse([
  {
    id: "manager-irina-sokolova",
    name: "Ирина Соколова",
    initials: "ИС",
    active: true,
    categories: [
      "corrugated_packaging",
      "adhesive_tape",
      "general_packaging",
    ],
    maxLoad: 4,
  },
  {
    id: "manager-maksim-orlov",
    name: "Максим Орлов",
    initials: "МО",
    active: true,
    categories: ["film", "protective_packaging", "general_packaging"],
    maxLoad: 3,
  },
  {
    id: "manager-anna-kuznetsova",
    name: "Анна Кузнецова",
    initials: "АК",
    active: true,
    categories: ["corrugated_packaging", "film", "general_packaging"],
    maxLoad: 3,
  },
]);
