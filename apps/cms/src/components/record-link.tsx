import { Link, useNavigate } from "@tanstack/react-router";
import { collections, postKinds, singletons } from "@www/contracts";
import type { ChangeSource, RecordRef } from "@www/contracts";
import type { ReactNode } from "react";

/** Who made a change, as words that follow "Deleted 2 hours ago". */
export const BY: Record<ChangeSource, string> = {
  cms: "in the CMS",
  mcp: "by an agent",
  schedule: "by the scheduler",
};

/** A link to the page that edits a record. */
export const RecordLink = ({
  record,
  className,
  onClick,
  children,
}: {
  record: RecordRef;
  className?: string;
  onClick?: () => void;
  children: ReactNode;
}) => {
  switch (record.type) {
    case "singleton": {
      return (
        <Link
          to="/singletons/$key"
          params={{ key: record.key }}
          className={className}
          onClick={onClick}
        >
          {children}
        </Link>
      );
    }
    case "entry": {
      return (
        <Link
          to="/collections/$collection/$id"
          params={{ collection: record.collection, id: record.id }}
          className={className}
          onClick={onClick}
        >
          {children}
        </Link>
      );
    }
    case "post": {
      return (
        <Link
          to="/posts/$kind/$id"
          params={{ kind: record.kind, id: record.id }}
          className={className}
          onClick={onClick}
        >
          {children}
        </Link>
      );
    }
    default: {
      const unknown: never = record;
      throw new Error(`Unknown record: ${JSON.stringify(unknown)}`);
    }
  }
};

/** The section a record belongs to, as the sidebar names it. */
export const sectionOf = (record: RecordRef) => {
  switch (record.type) {
    case "singleton": {
      return singletons[record.key].label;
    }
    case "entry": {
      return collections[record.collection].label;
    }
    case "post": {
      return postKinds[record.kind].label;
    }
    default: {
      const unknown: never = record;
      throw new Error(`Unknown record: ${JSON.stringify(unknown)}`);
    }
  }
};

/** Goes to the page that edits a record. */
export const useOpenRecord = () => {
  const navigate = useNavigate();
  return (record: RecordRef) => {
    switch (record.type) {
      case "singleton": {
        void navigate({ to: "/singletons/$key", params: { key: record.key } });
        return;
      }
      case "entry": {
        void navigate({
          to: "/collections/$collection/$id",
          params: { collection: record.collection, id: record.id },
        });
        return;
      }
      case "post": {
        void navigate({
          to: "/posts/$kind/$id",
          params: { kind: record.kind, id: record.id },
        });
        return;
      }
      default: {
        const unknown: never = record;
        throw new Error(`Unknown record: ${JSON.stringify(unknown)}`);
      }
    }
  };
};
