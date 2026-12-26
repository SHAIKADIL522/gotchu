import ChatWindow from "@/components/charts/ChatWindow";
export default async function Page({ searchParams }) {
  const { id } = await searchParams;
  return id ? (
    <ChatWindow key={id} id={String(id)} />
  ) : (
    <p className="pad">Chat not found.</p>
  );
}
