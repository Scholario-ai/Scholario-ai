import Image from "next/image";
import Link from "next/link";
import { BRAND_LOGO_FULL, BRAND_LOGO_MARK, BRAND_NAME } from "./brand";

type BrandLogoVariant = "full" | "mark";
type BrandLogoTone = "default" | "invert" | "plate";
type BrandLogoSize = "sm" | "md" | "lg" | "xl";

type Props = {
  variant?: BrandLogoVariant;
  tone?: BrandLogoTone;
  size?: BrandLogoSize;
  href?: string;
  priority?: boolean;
  className?: string;
  alt?: string;
  decorative?: boolean;
  ariaLabel?: string;
};

const sizeClass: Record<BrandLogoSize, string> = {
  sm: "brand-logo-size-sm",
  md: "brand-logo-size-md",
  lg: "brand-logo-size-lg",
  xl: "brand-logo-size-xl",
};

const toneClass: Record<BrandLogoTone, string> = {
  default: "",
  invert: "brand-logo-tone-invert",
  plate: "brand-logo-tone-plate",
};

export default function BrandLogo({
  variant = "full",
  tone = "default",
  size = "md",
  href,
  priority = false,
  className,
  alt,
  decorative = false,
  ariaLabel,
}: Props) {
  const asset = variant === "mark" ? BRAND_LOGO_MARK : BRAND_LOGO_FULL;
  const classes = [
    "brand-logo",
    variant === "mark" ? "brand-logo-mark" : "brand-logo-full",
    sizeClass[size],
    toneClass[tone],
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const image = (
    <Image
      className={classes}
      src={asset.src}
      alt={decorative ? "" : (alt ?? asset.alt ?? BRAND_NAME)}
      aria-hidden={decorative ? true : undefined}
      width={asset.width}
      height={asset.height}
      priority={priority}
    />
  );

  if (!href) return image;

  return (
    <Link
      className={"brand-logo-link" + (variant === "mark" ? " brand-logo-link-mark" : "")}
      href={href}
      aria-label={ariaLabel ?? `${BRAND_NAME} home`}
    >
      {image}
    </Link>
  );
}
