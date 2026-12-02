import type { FC, LinkHTMLAttributes, ReactNode } from "react";
import { Link, matchPath, useLocation } from "react-router-dom";
import classnames from "classnames";

interface Props {
  to: string;
  title: string;
  children: ReactNode;
  className?: string;
  activePaths?: string[];
}

const NavLink: FC<Props & LinkHTMLAttributes<HTMLElement>> = ({
  to,
  title,
  children,
  className,
  activePaths = [],
  ...linkProps
}) => {
  const location = useLocation();

  const isActive = [to, ...activePaths].some((path) =>
    matchPath({ path, end: false }, location.pathname),
  );

  return (
    <Link
      title={title}
      to={to}
      aria-current={isActive ? "page" : undefined}
      className={classnames("p-side-navigation__link", className)}
      {...linkProps}
    >
      {children}
    </Link>
  );
};

export default NavLink;
