"""Label layouts: what is printed on a label, as blocks placed on it."""

# fields -> services.helpers loads the services package, whose pdf_generator
# imports back into label_layouts. Loading services first fixes that order for
# every entry point (a bare `import src.label_layouts.classic` would otherwise fail).
import src.services  # noqa: F401
