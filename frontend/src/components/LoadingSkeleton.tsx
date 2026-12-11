interface LoadingSkeletonProps {
  rows?: number;
  label?: string;
}

export default function LoadingSkeleton({
  rows = 4,
  label = "正在加载..."
}: LoadingSkeletonProps) {
  return (
    <div className="skeleton-wrap" role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          className="skeleton-line"
          style={{ width: index === 0 ? "45%" : index % 2 === 0 ? "88%" : "100%" }}
        />
      ))}
    </div>
  );
}
