type PlaceholderPageProps = {
  title: string;
  description: string;
};

export default function PlaceholderPage({ title, description }: PlaceholderPageProps) {
  return (
    <section className="page-card">
      <p className="page-eyebrow">用户频道</p>
      <h1>{title}</h1>
      <p>{description}</p>
    </section>
  );
}
