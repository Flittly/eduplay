alter table tool_listing rename to tool_product;
alter table tool_product modify column published_version varchar(32) null;
alter table tool_product add column name varchar(100) not null default '';
alter table tool_product add column description varchar(512) not null default '';

create table tool_package (
    tool_code varchar(64) not null,
    version varchar(32) not null,
    name varchar(100) not null,
    description varchar(512) not null,
    entry_path text not null,
    package_name varchar(128) not null,
    sha256 varchar(64) not null,
    size_bytes bigint not null,
    created_at timestamp not null,
    primary key (tool_code, version),
    constraint fk_tool_package_product foreign key (tool_code) references tool_product(tool_code)
);
