using System;
using System.Text;
using Microsoft.EntityFrameworkCore;
using TouristSystem.Application;
using TouristSystem.Application.Interfaces;
using TouristSystem.Infrastructure;
using TouristSystem.WebApi.Middleware;
using TouristSystem.WebApi.Services;
using Serilog;
using Microsoft.OpenApi.Models;

var builder = WebApplication.CreateBuilder(args);

// Fail fast if required secrets are missing (they live in user-secrets / environment variables, not appsettings.json)
EnsureSetting(builder.Configuration, "ConnectionStrings:DefaultConnection");
EnsureSetting(builder.Configuration, "Jwt:SecretKey");

// Initialize Serilog Logger
Log.Logger = new LoggerConfiguration()
    .WriteTo.Console()
    .WriteTo.File("Logs/log-.txt", rollingInterval: RollingInterval.Day, shared: true)
    .CreateLogger();

builder.Host.UseSerilog();

// Add services to the container.
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUserService, CurrentUserService>();

// Background job: expires stale Pending bookings, completes finished ones
builder.Services.AddHostedService<BookingLifecycleService>();

// Background job: creates monthly copies of recurring partner expenses (rent, salaries ...)
builder.Services.AddHostedService<RecurringExpenseService>();
builder.Services.AddApplication();
builder.Services.AddInfrastructure(builder.Configuration);
builder.Services.AddControllers();

// AI Assistant Service — bind OpenAI options and register HttpClient + service
builder.Services.Configure<OpenAiOptions>(builder.Configuration.GetSection("OpenAi"));
builder.Services.AddHttpClient<IAiAssistantService, AiAssistantService>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(30);
});

// Enable Health Checks
builder.Services.AddHealthChecks();

// Configure CORS — only the frontend origins listed in "Cors:AllowedOrigins" may call the API
var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? Array.Empty<string>();
builder.Services.AddCors(options =>
{
    options.AddPolicy("FrontendPolicy", policy =>
    {
        policy.WithOrigins(allowedOrigins)
              .AllowAnyMethod()
              .AllowAnyHeader();
    });
});

// Configure Swagger with JWT Bearer inputs
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo { Title = "TouristSystem API", Version = "v1" });
    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Description = "JWT Authorization header using the Bearer scheme. Example: \"Authorization: Bearer {token}\"",
        Name = "Authorization",
        In = ParameterLocation.Header,
        Type = SecuritySchemeType.ApiKey,
        Scheme = "Bearer"
    });
    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference
                {
                    Type = ReferenceType.SecurityScheme,
                    Id = "Bearer"
                }
            },
            Array.Empty<string>()
        }
    });
});

var app = builder.Build();

// Apply migrations and seed initial database records
using (var scope = app.Services.CreateScope())
{
    var context = scope.ServiceProvider.GetRequiredService<TouristSystem.Infrastructure.Data.ApplicationDbContext>();
    context.Database.Migrate(); // ← Нав: автоматик migrations apply мекунад
    TouristSystem.Infrastructure.Data.Seed.DatabaseSeeder.Seed(context);
    TouristSystem.Infrastructure.Data.Seed.DatabaseSeeder.BackfillBookingPartners(context);
}

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

// ✅ Swagger дар Production ҳам кор кунад (барои тест кардани шиносон)
app.UseSwagger();
app.UseSwaggerUI(c =>
{
    c.SwaggerEndpoint("/swagger/v1/swagger.json", "TouristSystem API v1");
    c.RoutePrefix = "swagger";
});

// Global Exception Handler Middleware
app.UseMiddleware<ExceptionHandlingMiddleware>();

// Serilog Request Logging
app.UseSerilogRequestLogging();

app.UseStaticFiles();

app.UseHttpsRedirection();

app.UseCors("FrontendPolicy");

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

// Map Health Checks Endpoint
app.MapHealthChecks("/health");

app.Run();

static void EnsureSetting(IConfiguration configuration, string key)
{
    if (string.IsNullOrWhiteSpace(configuration[key]))
    {
        throw new InvalidOperationException(
            $"Required setting '{key}' is missing. " +
            $"For local development run in src/TouristSystem.WebApi: dotnet user-secrets set \"{key}\" \"<value>\". " +
            $"In production set the environment variable '{key.Replace(":", "__")}'.");
    }
}