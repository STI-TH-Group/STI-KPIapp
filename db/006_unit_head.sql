-- The org chart shows the head of a unit in its box, and the others when the box is opened.
ALTER TABLE unit_person ADD COLUMN is_head TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = heads the unit' AFTER title;
