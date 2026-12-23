/** Choose from a SelectMenu (src/components/ui/select-menu.tsx) as a person would: open it, click the option. */
export async function pick(field, option) {
  await field.click();
  await field.page().getByRole("option", { name: option }).first().click();
}
