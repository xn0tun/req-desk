import { managerSchema } from "../schemas";

export const demoManagers = managerSchema.array().parse([
  {
    id: "manager-irina-sokolova",
    name: "Ирина Соколова",
    initials: "ИС",
    active: true,
  },
  {
    id: "manager-maksim-orlov",
    name: "Максим Орлов",
    initials: "МО",
    active: true,
  },
  {
    id: "manager-anna-kuznetsova",
    name: "Анна Кузнецова",
    initials: "АК",
    active: true,
  },
]);
