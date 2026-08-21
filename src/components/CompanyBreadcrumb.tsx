export default function CompanyBreadcrumb({
  companyName,
  items = [],
}: {
  companyName: string;
  items?: string[];
}) {
  const path = ["Companies", companyName, ...items].filter(Boolean);

  return (
    <nav
      aria-label="Breadcrumb"
      className="flex flex-wrap items-center gap-2 font-montserrat text-[12px] font-medium text-[#7288A3]"
    >
      {path.map((item, index) => (
        <span key={`${item}-${index}`} className="contents">
          {index > 0 && <span className="text-[#A1B6C6]">/</span>}
          <span
            className={
              index === path.length - 1 ? "text-[#A1B6C6]" : undefined
            }
          >
            {item}
          </span>
        </span>
      ))}
    </nav>
  );
}
